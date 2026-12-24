<?php
/**
 * Talks to the payments API.
 *
 * @package Critorino
 */

defined( 'ABSPATH' ) || exit;

/** An answer that says no, with what to do about it. */
class Critorino_Error extends Exception {
	/**
	 * The API's own name for the problem, as in address_busy.
	 *
	 * @var string
	 */
	public $reason;

	/**
	 * Keeps the name next to the text.
	 *
	 * @param string $reason  Name of the problem.
	 * @param string $message Text for the shop's owner.
	 */
	public function __construct( $reason, $message ) {
		parent::__construct( $message );
		$this->reason = $reason;
	}
}

/** One client for each key. */
class Critorino_Api {
	const HOME          = 'https://api.critorino.com';
	const MOST_ATTEMPTS = 60000000;

	/**
	 * Address of the API.
	 *
	 * @var string
	 */
	private $home;

	/**
	 * The shop's key.
	 *
	 * @var string
	 */
	private $key;

	/**
	 * Remembers where to send requests.
	 *
	 * @param string $key  The shop's key, or an empty text to ask for one.
	 * @param string $home Address of the API.
	 */
	public function __construct( $key, $home = self::HOME ) {
		$this->key  = $key;
		$this->home = untrailingslashit( $home ? $home : self::HOME );
	}

	/**
	 * Sends one request.
	 *
	 * @param string      $method GET, POST or PATCH.
	 * @param string      $path   Path under /api/v1.
	 * @param array|null  $body   Fields to send.
	 * @param string|null $once   The same text for every try of the same thing, so it happens once.
	 * @return array The answer.
	 * @throws Critorino_Error When it is refused or does not arrive.
	 */
	public function send( $method, $path, $body = null, $once = null ) {
		$headers = array( 'Accept' => 'application/json' );
		if ( $this->key ) {
			$headers['Authorization'] = 'Bearer ' . $this->key;
		}
		if ( $once ) {
			$headers['Idempotency-Key'] = $once;
		}
		if ( null !== $body ) {
			$headers['Content-Type'] = 'application/json';
		}
		$answer = wp_remote_request(
			$this->home . '/api/v1' . $path,
			array(
				'method'  => $method,
				'headers' => $headers,
				'timeout' => 20,
				'body'    => null === $body ? null : wp_json_encode( $body ),
			)
		);
		if ( is_wp_error( $answer ) ) {
			throw new Critorino_Error( 'unreachable', $answer->get_error_message() ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Escaped where it is shown.
		}
		$data = json_decode( wp_remote_retrieve_body( $answer ), true );
		if ( wp_remote_retrieve_response_code( $answer ) >= 300 || ! is_array( $data ) ) {
			$error  = is_array( $data ) && isset( $data['error'] ) ? $data['error'] : array();
			$reason = isset( $error['code'] ) ? (string) $error['code'] : 'unknown';
			$text   = trim( ( isset( $error['message'] ) ? $error['message'] : __( 'The payment service did not answer as expected.', 'critorino' ) ) . ' ' . ( isset( $error['hint'] ) ? $error['hint'] : '' ) );
			throw new Critorino_Error( $reason, $text ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Escaped where it is shown.
		}
		return $data;
	}

	/**
	 * Gets a key. There is no account: a second of computing is what it costs.
	 *
	 * @param bool $live False for test networks.
	 * @return string
	 * @throws Critorino_Error When the service refuses.
	 */
	public function new_key( $live ) {
		$task = $this->send( 'GET', '/keys/challenge' );
		$bits = (int) $task['difficulty'];
		$text = $task['challenge'] . ':';
		for ( $try = 0; $try < self::MOST_ATTEMPTS; $try++ ) {
			$nonce = dechex( $try );
			$start = unpack( 'N', hash( 'sha256', $text . $nonce, true ) )[1];
			if ( 0 === $start >> ( 32 - $bits ) ) {
				$made = $this->send(
					'POST',
					'/keys',
					array(
						'mode'      => $live ? 'live' : 'test',
						'challenge' => $task['challenge'],
						'nonce'     => $nonce,
						'label'     => mb_substr( wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ), 0, 80 ),
					)
				);
				return $made['apiKey'];
			}
		}
		throw new Critorino_Error( 'work', __( 'A key could not be made this time. Save again to retry.', 'critorino' ) ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Escaped where it is shown.
	}
}
