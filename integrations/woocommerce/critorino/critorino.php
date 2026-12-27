<?php
/**
 * Plugin Name: Critorino: Crypto and Card Payments for WooCommerce
 * Plugin URI: https://critorino.com/integrations
 * Description: Take crypto and card payments to your own wallet: USDC, USDT, Bitcoin and more. No account to open and no monthly fee.
 * Version: 0.1.3
 * Requires at least: 6.5
 * Requires PHP: 8.0
 * Requires Plugins: woocommerce
 * Author: Critorino contributors
 * Author URI: https://critorino.com
 * License: MIT
 * License URI: https://opensource.org/licenses/MIT
 * Text Domain: critorino
 * Domain Path: /languages
 *
 * @package Critorino
 */

defined( 'ABSPATH' ) || exit;

define( 'CRITORINO_FILE', __FILE__ );
define( 'CRITORINO_VERSION', '0.1.3' );

require_once __DIR__ . '/includes/class-critorino-api.php';
require_once __DIR__ . '/includes/class-critorino-orders.php';

add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', CRITORINO_FILE, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', CRITORINO_FILE, true );
		}
	}
);

// One Spanish file serves every Spanish-speaking country.
add_filter(
	'load_textdomain_mofile',
	static function ( $file, $domain ) {
		return 'critorino' === $domain && ! is_readable( $file ) && str_starts_with( determine_locale(), 'es' )
			? __DIR__ . '/languages/critorino-es_ES.mo'
			: $file;
	},
	10,
	2
);
// The plugin is also downloaded from outside WordPress.org, which would bring translations by itself.
add_action(
	'init',
	static function () {
		load_plugin_textdomain( 'critorino', false, dirname( plugin_basename( CRITORINO_FILE ) ) . '/languages' ); // phpcs:ignore PluginCheck.CodeAnalysis.DiscouragedFunctions.load_plugin_textdomainFound
	}
);

add_action(
	'plugins_loaded',
	static function () {
		if ( ! class_exists( 'WC_Payment_Gateway' ) ) {
			return;
		}
		require_once __DIR__ . '/includes/class-critorino-gateway.php';
		add_filter( 'woocommerce_payment_gateways', static fn( $gateways ) => array_merge( $gateways, array( Critorino_Gateway::class ) ) );
		Critorino_Orders::listen();
	}
);

add_action(
	'woocommerce_blocks_payment_method_type_registration',
	static function ( $registry ) {
		require_once __DIR__ . '/includes/class-critorino-blocks.php';
		$registry->register( new Critorino_Blocks() );
	}
);

add_filter(
	'plugin_action_links_' . plugin_basename( __FILE__ ),
	static fn( $links ) => array_merge(
		array( '<a href="' . esc_url( admin_url( 'admin.php?page=wc-settings&tab=checkout&section=critorino' ) ) . '">' . esc_html__( 'Settings', 'critorino' ) . '</a>' ),
		$links
	)
);

register_deactivation_hook( __FILE__, static fn() => function_exists( 'as_unschedule_all_actions' ) ? as_unschedule_all_actions( Critorino_Orders::CHECK ) : null );
