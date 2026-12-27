<?php
/**
 * Shows the method in the block checkout, which is the one new shops get.
 *
 * @package Critorino
 */

defined( 'ABSPATH' ) || exit;

/** What the block checkout needs to know. The payment itself is made by Critorino_Gateway. */
class Critorino_Blocks extends \Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType {
	/**
	 * The same id as the gateway.
	 *
	 * @var string
	 */
	protected $name = 'critorino';

	/** Reads the gateway's settings. */
	public function initialize() {
		$this->settings = get_option( 'woocommerce_critorino_settings', array() );
	}

	/**
	 * Whether to offer it.
	 *
	 * @return bool
	 */
	public function is_active() {
		$gateways = WC()->payment_gateways()->payment_gateways();
		return isset( $gateways['critorino'] ) && $gateways['critorino']->is_available();
	}

	/**
	 * The script that puts it in the list.
	 *
	 * @return string[]
	 */
	public function get_payment_method_script_handles() {
		wp_register_script( 'critorino-checkout', plugins_url( 'assets/checkout.js', CRITORINO_FILE ), array( 'wc-blocks-registry', 'wc-settings', 'wp-element', 'wp-html-entities' ), CRITORINO_VERSION, true );
		return array( 'critorino-checkout' );
	}

	/**
	 * What the script shows.
	 *
	 * @return array
	 */
	public function get_payment_method_data() {
		$gateways = WC()->payment_gateways()->payment_gateways();
		return array(
			'title'       => $gateways['critorino']->title ?? '',
			'description' => $gateways['critorino']->description ?? '',
			'icon'        => plugins_url( 'assets/icon.svg', CRITORINO_FILE ),
		);
	}
}
