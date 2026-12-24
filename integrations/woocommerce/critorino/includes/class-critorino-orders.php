<?php
/**
 * Brings what happens to a payment into its order.
 *
 * @package Critorino
 */

defined( 'ABSPATH' ) || exit;

/**
 * A payment is believed only when the API is asked about it with the shop's own key. A notice, or a customer who comes back,
 * is just the reason to ask.
 */
class Critorino_Orders {
	const CHECK   = 'critorino_check_order';
	const PAYMENT = '_critorino_payment';
	const EARLIER = '_critorino_earlier';
	const TOLD    = '_critorino_told_';
	const LINK    = '_critorino_link';
	const STATUS  = '_critorino_status';
	const TOTAL   = '_critorino_total';
	const TRIES   = '_critorino_tries';
	const OLD     = 300;

	/** Starts listening for notices, planned checks and returning customers. */
	public static function listen() {
		add_action( self::CHECK, array( self::class, 'planned' ) );
		add_action( 'woocommerce_thankyou_critorino', array( self::class, 'returned' ) );
		add_action( 'woocommerce_order_status_cancelled', array( self::class, 'cancelled' ), 10, 2 );
		add_action(
			'rest_api_init',
			static fn() => register_rest_route(
				'critorino/v1',
				'/notice',
				array(
					'methods'             => 'POST',
					'callback'            => array( self::class, 'notice' ),
					// Anyone can knock; the signature decides who is let in.
					'permission_callback' => '__return_true',
				)
			)
		);
	}

	/**
	 * Plans the next look at an order. Every minute at first, then every five.
	 *
	 * @param int $order_id The order.
	 * @param int $tries    Looks so far.
	 */
	public static function plan( $order_id, $tries = 0 ) {
		$order_id = (int) $order_id;
		if ( function_exists( 'as_schedule_single_action' ) ) {
			// Asking whether one is planned would count the one running now, and there would never be a second.
			as_unschedule_action( self::CHECK, array( $order_id ), 'critorino' );
			as_schedule_single_action( time() + ( $tries < 15 ? MINUTE_IN_SECONDS : 5 * MINUTE_IN_SECONDS ), self::CHECK, array( $order_id ), 'critorino' );
		}
	}

	/**
	 * A planned look at an order.
	 *
	 * @param int $order_id The order.
	 */
	public static function planned( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || ! $order->get_meta( self::PAYMENT ) ) {
			return;
		}
		$tries = (int) $order->get_meta( self::TRIES ) + 1;
		$order->update_meta_data( self::TRIES, $tries );
		$order->save_meta_data();
		$waiting = false;
		foreach ( self::payments( $order ) as $payment ) {
			$waiting = ! self::refresh( $order, $payment ) || $waiting;
		}
		if ( $waiting ) {
			self::plan( $order_id, $tries );
		}
	}

	/**
	 * Every payment of an order, the current one first. A page that a newer one replaced can still be open on the customer's
	 * screen, and be paid.
	 *
	 * @param WC_Order $order The order.
	 * @return string[]
	 */
	private static function payments( $order ) {
		return array_merge( array( $order->get_meta( self::PAYMENT ) ), array_map( static fn( $kept ) => $kept->value, $order->get_meta( self::EARLIER, false ) ) );
	}

	/**
	 * A signed notice from the API.
	 *
	 * @param WP_REST_Request $request What was sent.
	 * @return WP_REST_Response
	 */
	public static function notice( $request ) {
		$body = $request->get_body();
		if ( ! self::signed( $body, (string) $request->get_header( 'critorino_signature' ), (string) get_option( 'critorino_notice_secret', '' ), time() ) ) {
			return new WP_REST_Response( array( 'error' => 'signature' ), 401 );
		}
		$event   = json_decode( $body, true );
		$payment = isset( $event['data']['payment']['id'] ) ? (string) $event['data']['payment']['id'] : '';
		foreach ( $payment ? array( self::PAYMENT, self::EARLIER ) : array() as $place ) {
			$orders = wc_get_orders(
				array(
					'limit'      => 1,
					'meta_key'   => $place, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key
					'meta_value' => $payment, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value
				)
			);
			foreach ( $orders as $order ) {
				self::refresh( $order, $payment );
			}
		}
		return new WP_REST_Response( array( 'received' => true ), 200 );
	}

	/**
	 * Whether a notice is from the API, recent and unchanged.
	 *
	 * @param string $body      What was signed.
	 * @param string $signature As in t=1700000000,v1=abcd.
	 * @param string $secret    Shared with the API.
	 * @param int    $now       Unix time.
	 * @return bool
	 */
	public static function signed( $body, $signature, $secret, $now ) {
		if ( '' === $secret || ! preg_match( '/^t=(\d{1,12}),v1=([0-9a-f]{64})$/', $signature, $parts ) || abs( $now - (int) $parts[1] ) > self::OLD ) {
			return false;
		}
		return hash_equals( hash_hmac( 'sha256', $parts[1] . '.' . $body, $secret ), $parts[2] );
	}

	/**
	 * A cancelled order gives its address back at once. If money is already on its way, the API refuses and keeps watching.
	 *
	 * @param int      $order_id The order.
	 * @param WC_Order $order    The order.
	 */
	public static function cancelled( $order_id, $order ) {
		if ( 'pending' !== $order->get_meta( self::STATUS ) ) {
			return;
		}
		try {
			Critorino_Gateway::api()->send( 'POST', '/payments/' . rawurlencode( $order->get_meta( self::PAYMENT ) ) . '/cancel', array() );
			$order->update_meta_data( self::STATUS, 'cancelled' );
			$order->save_meta_data();
		} catch ( Critorino_Error $error ) {
			self::plan( $order_id );
		}
	}

	/**
	 * What the customer sees on coming back to the shop.
	 *
	 * @param int $order_id The order.
	 */
	public static function returned( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || ! $order->get_meta( self::PAYMENT ) ) {
			return;
		}
		foreach ( self::payments( $order ) as $payment ) {
			if ( ! $order->is_paid() ) {
				self::refresh( $order, $payment );
			}
		}
		$status = $order->get_meta( self::STATUS );
		if ( $order->is_paid() ) {
			$text = __( 'Your payment arrived. Thank you.', 'critorino' );
		} elseif ( 'detected' === $status ) {
			$text = __( 'Your payment is on its way and the network is confirming it. You do not need to do anything.', 'critorino' );
		} elseif ( in_array( $status, array( 'late', 'underpaid' ), true ) ) {
			$text = __( 'Something arrived, but not the full amount in time. The shop will contact you.', 'critorino' );
		} elseif ( in_array( $status, array( 'expired', 'cancelled' ), true ) ) {
			$text = __( 'This payment has ended and nothing arrived. If you did send it, write to the shop with your transaction ID.', 'critorino' );
		} else {
			$text = __( 'We have not seen your payment yet. If you already sent it, this can take a few minutes.', 'critorino' );
		}
		echo '<p class="critorino-status">' . esc_html( $text ) . '</p>';
		if ( 'pending' === $status && $order->needs_payment() ) {
			echo '<p><a class="button" href="' . esc_url( $order->get_meta( self::LINK ) ) . '">' . esc_html__( 'Open the payment page', 'critorino' ) . '</a></p>';
		}
	}

	/**
	 * Asks the API about a payment of an order and moves the order to match.
	 *
	 * @param WC_Order    $order The order.
	 * @param string|null $id    One of its payments, or null for the current one.
	 * @return bool True when there is nothing more to wait for.
	 */
	public static function refresh( $order, $id = null ) {
		try {
			$payment = Critorino_Gateway::api()->send( 'GET', '/payments/' . rawurlencode( $id ? $id : $order->get_meta( self::PAYMENT ) ) );
		} catch ( Critorino_Error $error ) {
			return in_array( $error->reason, array( 'not_found', 'no_payment' ), true );
		}
		self::apply( $order, $payment );
		$last = isset( $payment['watchedUntil'] ) ? strtotime( $payment['watchedUntil'] ) : 0;
		return in_array( $payment['status'], array( 'paid', 'overpaid' ), true ) || time() > $last;
	}

	/**
	 * Moves an order to match its payment, once for each change.
	 *
	 * @param WC_Order $order   The order.
	 * @param array    $payment What the API says.
	 */
	public static function apply( $order, $payment ) {
		$status = (string) $payment['status'];
		if ( $payment['id'] !== $order->get_meta( self::PAYMENT ) ) {
			self::apply_earlier( $order, $payment );
			return;
		}
		if ( $status === $order->get_meta( self::STATUS ) ) {
			return;
		}
		$order->update_meta_data( self::STATUS, $status );
		$order->save_meta_data();
		$got = self::received( $payment );
		switch ( $status ) {
			case 'detected':
				if ( $order->has_status( array( 'pending', 'failed', 'cancelled' ) ) ) {
					/* translators: %s: amounts, as in 25 USDC on BASE */
					$order->update_status( 'on-hold', sprintf( __( 'A payment is arriving: %s. Do not deliver until it is confirmed.', 'critorino' ), $got ) );
				}
				break;
			case 'paid':
			case 'overpaid':
				if ( ! $order->is_paid() ) {
					$order->set_transaction_id( $payment['id'] );
					$order->payment_complete( $payment['id'] );
				}
				/* translators: %s: amounts, as in 25 USDC on BASE */
				$order->add_order_note( sprintf( 'paid' === $status ? __( 'Paid: %s, in your wallet.', 'critorino' ) : __( 'Paid with more than was due: %s, in your wallet. If the customer asks, send the extra back to an address they give you.', 'critorino' ), $got ) );
				break;
			case 'late':
			case 'underpaid':
				if ( ! $order->is_paid() ) {
					/* translators: %s: amounts, as in 25 USDC on BASE */
					$text = 'late' === $status ? __( 'The full amount arrived after the deadline: %s. Decide whether to accept it, because the price may have moved.', 'critorino' ) : __( 'Only part of the amount arrived: %s. Ask the customer for the rest, or send it back to an address they give you.', 'critorino' );
					$order->update_status( 'on-hold', sprintf( $text, $got ) );
				}
				break;
			case 'expired':
				$order->add_order_note( __( 'The payment page expired and nothing arrived. The customer can pay again from the order.', 'critorino' ) );
				break;
		}
	}

	/**
	 * Money on a page that a newer one had replaced. The full amount in time completes the order like any other, and the newer page
	 * is closed so that nobody pays twice.
	 *
	 * @param WC_Order $order   The order.
	 * @param array    $payment What the API says.
	 */
	private static function apply_earlier( $order, $payment ) {
		$status = (string) $payment['status'];
		$told   = self::TOLD . $payment['id'];
		if ( ! in_array( $status, array( 'paid', 'overpaid', 'late', 'underpaid' ), true ) || $status === $order->get_meta( $told ) ) {
			return;
		}
		$order->update_meta_data( $told, $status );
		$order->save_meta_data();
		$got = self::received( $payment );
		if ( $order->is_paid() ) {
			/* translators: %s: amounts, as in 25 USDC on BASE */
			$order->add_order_note( sprintf( __( 'More money arrived for this order, on a payment page it had before: %s. If the customer paid twice, send one back.', 'critorino' ), $got ) );
		} elseif ( in_array( $status, array( 'paid', 'overpaid' ), true ) && (float) $payment['amount'] >= (float) $order->get_meta( self::TOTAL ) ) {
			$order->set_transaction_id( $payment['id'] );
			$order->payment_complete( $payment['id'] );
			/* translators: %s: amounts, as in 25 USDC on BASE */
			$order->add_order_note( sprintf( __( 'Paid: %s, in your wallet.', 'critorino' ), $got ) );
			self::cancelled( $order->get_id(), $order );
		} else {
			/* translators: %s: amounts, as in 25 USDC on BASE */
			$order->update_status( 'on-hold', sprintf( __( 'Money arrived on a payment page this order had before: %s. Look at it before you deliver or ask for more.', 'critorino' ), $got ) );
		}
	}

	/**
	 * What arrived, for a note.
	 *
	 * @param array $payment What the API says.
	 * @return string
	 */
	private static function received( $payment ) {
		$parts = array();
		foreach ( $payment['rails'] as $rail ) {
			if ( '0' !== $rail['receivedAtomic'] || '0' !== $rail['unconfirmedAtomic'] ) {
				$parts[] = $rail['received'] . ' ' . $rail['coin'] . ' ' . $rail['network'] . ' ' . $rail['address'];
			}
		}
		return $parts ? implode( ', ', $parts ) : __( 'amount not known yet', 'critorino' );
	}
}
