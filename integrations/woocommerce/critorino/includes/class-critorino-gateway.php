<?php
/**
 * The payment method and its settings.
 *
 * @package Critorino
 */

defined( 'ABSPATH' ) || exit;

/** Sends the customer to a checkout page that pays the shop's own wallet. */
class Critorino_Gateway extends WC_Payment_Gateway {
	const FAMILIES  = array(
		'evm'     => array( 'ETHEREUM', 'BASE', 'ARBITRUM', 'POLYGON', 'BNB' ),
		'tron'    => array( 'TRON' ),
		'bitcoin' => array( 'BITCOIN' ),
		'solana'  => array( 'SOLANA' ),
	);
	const RAILS     = array(
		'BASE:USDC'     => 'USDC, Base',
		'SOLANA:USDC'   => 'USDC, Solana',
		'POLYGON:USDC'  => 'USDC, Polygon',
		'ARBITRUM:USDC' => 'USDC, Arbitrum',
		'ETHEREUM:USDC' => 'USDC, Ethereum',
		'BNB:USDC'      => 'USDC, BNB Smart Chain',
		'TRON:USDT'     => 'USDT, TRON',
		'BNB:USDT'      => 'USDT, BNB Smart Chain',
		'ETHEREUM:USDT' => 'USDT, Ethereum',
		'SOLANA:USDT'   => 'USDT, Solana',
		'BITCOIN:BTC'   => 'BTC, Bitcoin',
		'ETHEREUM:ETH'  => 'ETH, Ethereum',
		'SOLANA:SOL'    => 'SOL, Solana',
		'BNB:BNB'       => 'BNB, BNB Smart Chain',
	);
	const USUAL     = array( 'BASE:USDC', 'SOLANA:USDC', 'POLYGON:USDC', 'TRON:USDT', 'BNB:USDT', 'BITCOIN:BTC', 'ETHEREUM:ETH', 'SOLANA:SOL' );
	const MOST      = 12;
	const CONNECTED = 'critorino_connected';
	const SECRET    = 'critorino_notice_secret';

	/** Describes the method to WooCommerce. */
	public function __construct() {
		$this->id                 = 'critorino';
		$this->method_title       = 'Critorino';
		$this->method_description = __( 'Take crypto and card payments to your own wallet: USDC, USDT, Bitcoin and more. No account to open and no monthly fee.', 'critorino' );
		$this->has_fields         = false;
		$this->supports           = array( 'products' );
		$this->icon               = plugins_url( 'assets/icon.svg', CRITORINO_FILE );
		$this->init_form_fields();
		$this->init_settings();
		$this->title       = $this->words( $this->get_option( 'title' ), __( 'Crypto', 'critorino' ), __( 'Card or crypto', 'critorino' ) );
		$this->description = $this->words( $this->get_option( 'description' ), __( 'Pay from your crypto wallet. The next page shows the coins you can use and the exact amount, and tells you when it arrives.', 'critorino' ), __( 'Pay by card or from your crypto wallet. The next page shows the ways you can pay and the exact amount, and tells you when it arrives. For a card, the card provider may ask for ID.', 'critorino' ) );
		add_action( 'woocommerce_update_options_payment_gateways_critorino', array( $this, 'process_admin_options' ) );
	}

	/**
	 * A client with the shop's key.
	 *
	 * @param string|null $key Another key.
	 * @return Critorino_Api
	 */
	public static function api( $key = null ) {
		$saved = get_option( 'woocommerce_critorino_settings', array() );
		/** A copy of the API at another address, for tests. */
		return new Critorino_Api( null === $key ? (string) ( $saved['api_key'] ?? '' ) : $key, apply_filters( 'critorino_api_home', Critorino_Api::HOME ) );
	}

	/**
	 * Whether cards are offered: they pay out on Polygon, and only with real money.
	 *
	 * @return bool
	 */
	private function cards() {
		return 'off' !== $this->get_option( 'card', 'off' ) && 'live' === $this->get_option( 'mode' ) && trim( $this->get_option( 'evm' ) );
	}

	/**
	 * The owner's own words, or ours for what the shop accepts.
	 *
	 * @param string $own   What the owner wrote, if anything.
	 * @param string $plain Ours, for crypto alone.
	 * @param string $cards Ours, when cards are offered too.
	 * @return string
	 */
	private function words( $own, $plain, $cards ) {
		return '' !== trim( $own ) && $own !== $plain ? $own : ( $this->cards() ? $cards : $plain );
	}

	/** The settings, in the order a new shop fills them. */
	public function init_form_fields() {
		$currency          = get_woocommerce_currency();
		$wallet            = __( 'Best: your wallet\'s extended public key (starts with xpub, or zpub for Bitcoin). Every order then gets its own address, and the payment service can see that account\'s history. Or paste receiving addresses, one per line: each serves one customer at a time.', 'critorino' );
		$this->form_fields = array(
			'enabled'     => array(
				'title'   => __( 'Offer it', 'critorino' ),
				'type'    => 'checkbox',
				'label'   => __( 'Show this payment method at checkout', 'critorino' ),
				'default' => 'no',
			),
			'wallets'     => array(
				'title'       => __( 'Where the money goes', 'critorino' ),
				'type'        => 'title',
				'description' => __( 'Fill in one or more. Only public keys and addresses: never paste a recovery phrase or private key here or anywhere else.', 'critorino' ),
			),
			'evm'         => array(
				'title'       => __( 'Ethereum, Base, Arbitrum, Polygon and BNB Smart Chain', 'critorino' ),
				'type'        => 'textarea',
				'placeholder' => '0x...',
				'description' => $wallet,
				'desc_tip'    => false,
			),
			'tron'        => array(
				'title'       => 'TRON',
				'type'        => 'textarea',
				'placeholder' => 'T...',
			),
			'bitcoin'     => array(
				'title'       => 'Bitcoin',
				'type'        => 'textarea',
				'placeholder' => 'zpub... / bc1...',
			),
			'solana'      => array(
				'title'       => 'Solana',
				'type'        => 'textarea',
				'description' => __( 'One address is enough: every payment carries its own reference.', 'critorino' ),
			),
			'coins'       => array(
				'title'       => __( 'Coins to accept', 'critorino' ),
				'type'        => 'multiselect',
				'class'       => 'wc-enhanced-select',
				'options'     => self::RAILS,
				'default'     => self::USUAL,
				/* translators: %d: a number */
				'description' => sprintf( __( 'Up to %d. Those without a wallet above are left out.', 'critorino' ), self::MOST ),
			),
			'conversions' => array(
				'title'       => __( 'Other coins', 'critorino' ),
				'type'        => 'checkbox',
				'label'       => __( 'Let customers pay with Monero, Litecoin and other coins. You receive USDT, at no cost to you.', 'critorino' ),
				'default'     => 'yes',
				'description' => __( 'Works when you accept USDT on TRON or Ethereum. A conversion service holds the coins for a few minutes, and may ask the customer for ID if it flags a transaction.', 'critorino' ),
			),
			'card'        => array(
				'title'       => __( 'Cards', 'critorino' ),
				'type'        => 'select',
				'default'     => 'off',
				'options'     => array(
					'off'      => __( 'No cards', 'critorino' ),
					'seller'   => __( 'Accept cards; I pay the service fee', 'critorino' ),
					'customer' => __( 'Accept cards; the customer pays the service fee', 'critorino' ),
				),
				/* translators: 1 and 2: the start and end of a link */
				'description' => sprintf( __( 'You receive USDC on Polygon, so fill in the first wallet. One service fee per card payment (%1$ssee the fees%2$s), shown before the customer pays. The card provider may ask your customer, never you, for ID. Orders too small for a card are paid in crypto. Making the customer pay the fee can cost you sales.', 'critorino' ), '<a href="https://critorino.com/guides/fees-and-limits" target="_blank" rel="noopener">', '</a>' ),
			),
			'words'       => array(
				'title' => __( 'What the customer reads', 'critorino' ),
				'type'  => 'title',
			),
			'title'       => array(
				'title'       => __( 'Name', 'critorino' ),
				'type'        => 'safe_text',
				'default'     => '',
				'placeholder' => __( 'Crypto', 'critorino' ) . ' / ' . __( 'Card or crypto', 'critorino' ),
				'description' => __( 'Leave both empty and they say what your shop accepts, with or without cards.', 'critorino' ),
			),
			'description' => array(
				'title'   => __( 'Description', 'critorino' ),
				'type'    => 'textarea',
				'default' => '',
			),
			'more'        => array(
				'title' => __( 'Details', 'critorino' ),
				'type'  => 'title',
			),
			'rate'        => 'USD' === $currency ? null : array(
				/* translators: %s: currency code, as in COP */
				'title'       => sprintf( __( 'How many %s is one US dollar', 'critorino' ), $currency ),
				'type'        => 'text',
				'default'     => '',
				'description' => __( 'Your prices are divided by this number. You choose it, and it stays until you change it.', 'critorino' ),
			),
			'minutes'     => array(
				'title'             => __( 'Minutes to pay', 'critorino' ),
				'type'              => 'number',
				'default'           => '60',
				'custom_attributes' => array(
					'min' => '15',
					'max' => '1440',
				),
				'description'       => __( 'Amounts in Bitcoin and other coins that change price stay fixed for this long.', 'critorino' ),
			),
			'mode'        => array(
				'title'       => __( 'Real money or a test', 'critorino' ),
				'type'        => 'select',
				'default'     => 'live',
				'options'     => array(
					'live' => __( 'Real payments', 'critorino' ),
					'test' => __( 'Test networks: coins without value', 'critorino' ),
				),
				'description' => __( 'Changing it makes a new key.', 'critorino' ),
			),
			'api_key'     => array(
				'title'       => __( 'Key', 'critorino' ),
				'type'        => 'password',
				'description' => __( 'Leave it empty. One is made when you save, with no account and nothing to sign up for. The shop then sends each order\'s number and total to api.critorino.com, which watches your addresses and tells the shop when the money arrives.', 'critorino' ),
			),
		);
		$this->form_fields = array_filter( $this->form_fields );
	}

	/**
	 * Saves the settings, then gives the wallets to the payment service.
	 *
	 * @return bool
	 */
	public function process_admin_options() {
		foreach ( array_keys( self::FAMILIES ) as $family ) {
			if ( self::is_secret( (string) ( $this->get_post_data()[ $this->get_field_key( $family ) ] ?? '' ) ) ) {
				WC_Admin_Settings::add_error( __( 'That looks like a recovery phrase or a private key. Nothing was saved or sent. Critorino never needs one: paste a public key or an address. If you have pasted it anywhere else, move your money to a new wallet.', 'critorino' ) );
				return false;
			}
		}
		$saved = parent::process_admin_options();
		$this->init_settings();
		if ( 'yes' !== $this->get_option( 'enabled' ) ) {
			return $saved;
		}
		try {
			$this->connect();
		} catch ( Critorino_Error $error ) {
			WC_Admin_Settings::add_error( 'Critorino: ' . $error->getMessage() );
		}
		if ( ! $this->rate() ) {
			WC_Admin_Settings::add_error( __( 'Critorino: say how many of your currency one US dollar is, or customers will not see this method.', 'critorino' ) );
		}
		return $saved;
	}

	/**
	 * A recovery phrase, an extended private key or a private key.
	 *
	 * @param string $text What was typed.
	 * @return bool
	 */
	public static function is_secret( $text ) {
		$text = trim( $text );
		return (bool) preg_match( '/^(?:[a-z]+\s+){11,}[a-z]+$/i', $text )
			|| preg_match( '/\b[xyztuv]prv[A-Za-z0-9]{20,}/', $text )
			|| preg_match( '/(?:^|\s)(?:0x)?[0-9a-f]{64}(?:\s|$)/i', $text )
			|| preg_match( '/(?:^|\s)(?:[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}|[1-9A-HJ-NP-Za-km-z]{86,88})(?:\s|$)/', $text );
	}

	/**
	 * Makes a key if there is none, uploads what changed and asks to be told about payments.
	 *
	 * @throws Critorino_Error When the service refuses something.
	 */
	private function connect() {
		$live = 'test' !== $this->get_option( 'mode' );
		$key  = $this->get_option( 'api_key' );
		$done = get_option( self::CONNECTED, array() );
		if ( ! $key || str_starts_with( $key, 'crt_live_' ) !== $live ) {
			$key = self::api( '' )->new_key( $live );
			$this->update_option( 'api_key', $key );
			$done = array();
		}
		if ( ( $done['key'] ?? '' ) !== wp_hash( $key ) ) {
			$done = array( 'key' => wp_hash( $key ) );
		}
		$api = self::api( $key );
		foreach ( self::FAMILIES as $family => $networks ) {
			$lines = preg_split( '/[\s,]+/', $this->get_option( $family ), -1, PREG_SPLIT_NO_EMPTY );
			$mark  = wp_hash( implode( ' ', $lines ) );
			if ( ( $done[ $family ] ?? '' ) === $mark || ( ! $lines && empty( $done[ $family ] ) ) ) {
				continue;
			}
			if ( ! empty( $done[ $family ] ) ) {
				self::disconnect( $api, $family );
			}
			if ( $lines && preg_match( '/^[xyztuv]pub/', $lines[0] ) ) {
				$answer = $api->send(
					'POST',
					'/watch-keys',
					array(
						'kind' => strtoupper( $family ),
						'key'  => $lines[0],
					)
				);
				/* translators: 1: a network, 2: an address */
				WC_Admin_Settings::add_message( sprintf( __( 'Critorino, %1$s: the first address is %2$s. Check that your wallet shows the same one.', 'critorino' ), $this->form_fields[ $family ]['title'], $answer['firstAddress'] ) );
			} elseif ( $lines ) {
				if ( 1 === count( $lines ) && 'solana' !== $family ) {
					/* translators: %s: networks */
					WC_Admin_Settings::add_message( sprintf( __( 'Critorino, %s: with one address, one customer can pay at a time. Paste your wallet\'s extended public key, or more addresses, to serve several.', 'critorino' ), $this->form_fields[ $family ]['title'] ) );
				}
				foreach ( $networks as $network ) {
					$api->send(
						'POST',
						'/addresses',
						array(
							'network'   => $network,
							'addresses' => array_slice( $lines, 0, 'SOLANA' === $network ? 1 : 100 ),
							'reuse'     => true,
						)
					);
				}
			}
			$done[ $family ] = $lines ? $mark : '';
			update_option( self::CONNECTED, $done, false );
		}
		if ( empty( $done['notices'] ) ) {
			try {
				$answer = $api->send( 'PATCH', '/merchant', array( 'webhookUrl' => rest_url( 'critorino/v1/notice' ) ) );
				update_option( self::SECRET, $answer['webhookSecret'], false );
				$done['notices'] = true;
				update_option( self::CONNECTED, $done, false );
			} catch ( Critorino_Error $error ) {
				WC_Admin_Settings::add_message( __( 'Critorino: this shop\'s address cannot receive notices (it needs a public https address), so orders are checked every minute instead.', 'critorino' ) );
			}
		}
	}

	/**
	 * Takes an old wallet out before a new one goes in.
	 *
	 * @param Critorino_Api $api    Client.
	 * @param string        $family One of FAMILIES.
	 * @throws Critorino_Error When an open payment still uses it.
	 */
	private static function disconnect( $api, $family ) {
		foreach ( $api->send( 'GET', '/watch-keys' )['data'] as $watched ) {
			if ( strtoupper( $family ) === $watched['kind'] ) {
				$api->send( 'DELETE', '/watch-keys/' . $watched['id'] );
			}
		}
		foreach ( self::FAMILIES[ $family ] as $network ) {
			$api->send( 'DELETE', '/addresses', array( 'network' => $network ) );
		}
	}

	/**
	 * How many of the shop's currency one dollar is, or 0 when not set.
	 *
	 * @return float
	 */
	private function rate() {
		$rate = 'USD' === get_woocommerce_currency() ? 1.0 : (float) wc_format_decimal( $this->get_option( 'rate' ) );
		/**
		 * Lets a shop bring its own exchange rate.
		 *
		 * @param float  $rate     Units of the shop's currency in one US dollar.
		 * @param string $currency The shop's currency.
		 */
		return max( 0.0, (float) apply_filters( 'critorino_usd_rate', $rate, get_woocommerce_currency() ) );
	}

	/**
	 * Network and coin pairs that have a wallet.
	 *
	 * @return array
	 */
	public function rails() {
		$rails = array();
		foreach ( (array) $this->get_option( 'coins', self::USUAL ) as $rail ) {
			list( $network, $coin ) = array_pad( explode( ':', $rail ), 2, '' );
			foreach ( self::FAMILIES as $family => $networks ) {
				if ( isset( self::RAILS[ $rail ] ) && in_array( $network, $networks, true ) && trim( $this->get_option( $family ) ) ) {
					$rails[] = compact( 'network', 'coin' );
				}
			}
		}
		return array_slice( $rails, 0, self::MOST );
	}

	/**
	 * Offered only when a payment could be made.
	 *
	 * @return bool
	 */
	public function is_available() {
		return parent::is_available() && $this->get_option( 'api_key' ) && $this->rate() && $this->rails();
	}

	/**
	 * Makes the payment and sends the customer to its page.
	 *
	 * @param int $order_id The order.
	 * @return array
	 */
	public function process_payment( $order_id ) {
		$order = wc_get_order( $order_id );
		$total = (string) ( ceil( round( $order->get_total() / $this->rate() * 100, 4 ) ) / 100 );
		$total = number_format( (float) $total, 2, '.', '' );
		try {
			$payment = $this->current( $order, $total );
			if ( ! $payment ) {
				$payment = $this->create( $order, $total );
			}
		} catch ( Critorino_Error $error ) {
			$busy = in_array( $error->reason, array( 'address_busy', 'no_address' ), true );
			$order->add_order_note(
				$busy
					? __( 'Every address you gave Critorino is waiting for another order\'s payment. Add more in its settings, or paste your wallet\'s extended public key once and never run out.', 'critorino' )
					/* translators: %s: what went wrong */
					: sprintf( __( 'Critorino could not start the payment: %s', 'critorino' ), $error->getMessage() )
			);
			wc_add_notice(
				$busy
					? __( 'Another customer is paying this way right now. Try again in a few minutes, or choose another method.', 'critorino' )
					: __( 'This payment method is not working right now. Try again in a minute, or choose another one.', 'critorino' ),
				'error'
			);
			return array( 'result' => 'failure' );
		}
		return array(
			'result'   => 'success',
			'redirect' => $payment['checkoutUrl'],
		);
	}

	/**
	 * The payment this order already has, if the customer can still use it.
	 *
	 * @param WC_Order $order The order.
	 * @param string   $total Dollars.
	 * @return array|null
	 */
	private function current( $order, $total ) {
		if ( ! $order->get_meta( Critorino_Orders::PAYMENT ) || $order->get_meta( Critorino_Orders::TOTAL ) !== $total ) {
			return null;
		}
		try {
			$payment = self::api()->send( 'GET', '/payments/' . rawurlencode( $order->get_meta( Critorino_Orders::PAYMENT ) ) );
		} catch ( Critorino_Error $error ) {
			return null;
		}
		$usable = in_array( $payment['status'], array( 'pending', 'detected' ), true ) && strtotime( $payment['expiresAt'] ) > time() + 5 * MINUTE_IN_SECONDS;
		return $usable && $payment['checkoutUrl'] ? $payment : null;
	}

	/**
	 * Asks for a new payment.
	 *
	 * @param WC_Order $order The order.
	 * @param string   $total Dollars.
	 * @return array
	 * @throws Critorino_Error When it is refused.
	 */
	private function create( $order, $total ) {
		$shop  = substr( md5( home_url() ), 0, 4 );
		$old   = $order->get_meta( Critorino_Orders::PAYMENT );
		$again = $old ? '-' . strtoupper( substr( md5( $old ), 0, 4 ) ) : '';
		$name  = strtoupper( 'WC-' . $shop . '-' . preg_replace( '/[^A-Za-z0-9-]/', '', (string) $order->get_order_number() ) ) . $again;
		$body  = array(
			'reference'        => substr( $name, 0, 40 ),
			'amount'           => $total,
			'currency'         => 'USD',
			'accept'           => $this->rails(),
			'expiresInMinutes' => min( 1440, max( 15, (int) $this->get_option( 'minutes', 60 ) ) ),
			'label'            => mb_substr( wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ), 0, 80 ),
			/* translators: %s: order number */
			'description'      => sprintf( __( 'Order %s', 'critorino' ), $order->get_order_number() ),
			'returnUrl'        => $order->get_checkout_order_received_url(),
			'conversions'      => 'yes' === $this->get_option( 'conversions', 'yes' ),
			// A busy address, or an amount too small for a card, must not stop a sale that another coin can make.
			'skipUnavailable'  => true,
		);
		if ( str_starts_with( determine_locale(), 'es' ) ) {
			$body['language'] = 'es';
		}
		if ( $this->cards() ) {
			$body['card'] = $this->get_option( 'card' );
		}
		$once = strtolower( $body['reference'] ) . '-' . substr( md5( wp_json_encode( $body ) ), 0, 12 );
		try {
			$payment = self::api()->send( 'POST', '/payments', $body, $once );
		} catch ( Critorino_Error $error ) {
			// With few addresses, the page this same order had before may hold the last one.
			if ( ! $old || ! in_array( $error->reason, array( 'address_busy', 'no_address' ), true ) ) {
				throw $error;
			}
			self::api()->send( 'POST', '/payments/' . rawurlencode( $old ) . '/cancel', array() );
			$payment = self::api()->send( 'POST', '/payments', $body, $once . '-a' );
		}
		if ( empty( $payment['checkoutUrl'] ) ) {
			throw new Critorino_Error( 'no_page', __( 'The service has no payment page for test networks yet.', 'critorino' ) ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Escaped where it is shown.
		}
		if ( $old && $old !== $payment['id'] ) {
			$order->add_meta_data( Critorino_Orders::EARLIER, $old );
		}
		$order->update_meta_data( Critorino_Orders::PAYMENT, $payment['id'] );
		$order->update_meta_data( Critorino_Orders::LINK, $payment['checkoutUrl'] );
		$order->update_meta_data( Critorino_Orders::STATUS, $payment['status'] );
		$order->update_meta_data( Critorino_Orders::TOTAL, $total );
		$order->update_meta_data( Critorino_Orders::TRIES, 0 );
		$order->save();
		Critorino_Orders::plan( $order->get_id() );
		return $payment;
	}
}
