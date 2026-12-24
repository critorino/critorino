/* Puts the payment method in WooCommerce's block checkout. Plain JavaScript, because WordPress loads it as it is. */
( function ( registry, settings, element, entities ) {
	const data = settings.getSetting( 'critorino_data', {} );
	const text = ( value ) => entities.decodeEntities( value || '' );
	const make = element.createElement;
	const Description = () => text( data.description );
	const Label = () =>
		make(
			'span',
			{ style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } },
			make( 'img', { src: data.icon, alt: '', width: 24, height: 24 } ),
			text( data.title )
		);
	registry.registerPaymentMethod( {
		name: 'critorino',
		label: make( Label ),
		content: make( Description ),
		edit: make( Description ),
		canMakePayment: () => true,
		ariaLabel: text( data.title ),
		supports: { features: [ 'products' ] },
	} );
} )( window.wc.wcBlocksRegistry, window.wc.wcSettings, window.wp.element, window.wp.htmlEntities );
