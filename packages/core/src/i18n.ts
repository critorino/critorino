export const SUPPORTED_LOCALES = ["es"] as const;
export type Locale = "en" | (typeof SUPPORTED_LOCALES)[number];
export type Translate = (text: string) => string;

const STRINGS: Record<Exclude<Locale, "en">, Record<string, string>> = {
  es: {

    "This payment link is empty.": "Este enlace de pago está vacío.",
    "This payment link could not be opened.": "No se pudo abrir este enlace de pago.",
    "This payment link was reported to us and we switched it off. Do not pay it. If you already did, open a ticket on our support page with your transaction ID.": "Este enlace de pago fue denunciado y lo desactivamos. No lo pague. Si ya pagó, abra un caso en nuestra página de ayuda con el ID de su transacción.",
    "This payment link is damaged. Ask the seller for a new one.": "Este enlace de pago está dañado. Pida uno nuevo al vendedor.",
    "This link has no address for that network.": "Este enlace no tiene una dirección para esa red.",

    Order: "Pedido",
    "For {usd}. The amount stays the same until the time to pay runs out.": "Por {usd}. El monto no cambia hasta que se acabe el tiempo para pagar.",
    "{network} is not answering right now, so this page could not notice a payment. Wait a moment before you send.":
      "{network} no responde en este momento, así que esta página no podría notar un pago. Espere un momento antes de enviar.",
    "{network} is not answering right now. A payment you already sent is safe, and this page keeps checking.":
      "{network} no responde en este momento. Un pago que ya envió está a salvo, y esta página sigue revisando.",
    "Order summary": "Resumen del pedido",
    "1 item": "1 artículo",
    "{count} items": "{count} artículos",
    "Shipping": "Envío",
    "Tax": "Impuesto",
    "Discount": "Descuento",
    "Total": "Total",
    "The seller set this amount in {coin}, so it does not change with the price.":
      "El vendedor fijó este monto en {coin}, así que no cambia con el precio.",
    "Send {coin} on {network} only, to the address above. This address expects the {coin} token at {token}. A different token, or {coin} sent on any other network, will not arrive and usually cannot be recovered.":
      "Envíe solo {coin} por la red {network}, a la dirección de arriba. Esa dirección espera el token {coin} del contrato {token}. Otro token, o {coin} enviado por cualquier otra red, no llegará y normalmente no se puede recuperar.",
    "Send {coin} on {network} only, to the address above. {coin} sent on any other network will not arrive and usually cannot be recovered.":
      "Envíe solo {coin} por la red {network}, a la dirección de arriba. {coin} enviado por cualquier otra red no llegará y normalmente no se puede recuperar.",
    "Coin payments go straight to the seller's wallet. Nobody will ever ask you for a recovery phrase or a private key.":
      "Los pagos con monedas van directo a la billetera del vendedor. Nadie le pedirá nunca una frase de recuperación ni una clave privada.",
    "Pay {amount}": "Pagar {amount}",
    "on {network}": "en {network}",
    "Hello,": "Hola:",
    "Here is your payment request from {name}.": "Esta es su solicitud de pago de {name}.",
    "Amount": "Monto",
    "Send to this address:": "Envíe a esta dirección:",
    "Please pay before {date}.": "Por favor pague antes del {date}.",
    "Open the checkout:": "Abra la página de pago:",
    "Payment request {order} - {name}": "Solicitud de pago {order} - {name}",
    "Payment link": "Enlace de pago",
    "Or pay in a browser": "O pague en un navegador",
    "Token": "Token",
    "Time left to pay": "Tiempo restante para pagar",


    "Send exactly": "Envíe exactamente",
    Copy: "Copiar",
    "Open in my wallet app": "Abrir en mi billetera",
    "Or scan this from another device": "O escanéelo desde otro dispositivo",
    "Payment QR code": "Código QR de pago",
    "Copy the amount": "Copiar el monto",
    "Copy the address": "Copiar la dirección",
    "Copy your pass": "Copiar tu pase",

    "Send payment": "Enviar pago",
    "Browser wallet": "Billetera del navegador",
    "Bitcoin wallet": "Billetera de Bitcoin",
    "Confirm the payment in your wallet...": "Confirme el pago en su billetera...",
    "The wallet returned no account.": "La billetera no devolvió ninguna cuenta.",
    "Unlock your TRON wallet and try again.": "Desbloquee su billetera TRON e inténtelo de nuevo.",
    "The payment could not be sent.": "No se pudo enviar el pago.",
    "The price moved while you were paying. Check the new amount and send again.":
      "El precio cambió mientras pagaba. Revise el nuevo monto y envíe de nuevo.",
    "The Bitcoin wallet could not complete this request.": "La billetera de Bitcoin no pudo completar esta solicitud.",
    "The price moved, so the amount was updated.": "El precio cambió, así que se actualizó el monto.",
    "{usd} at {rate} per {coin}.": "{usd} a {rate} por {coin}.",
    "Live prices are unavailable, so {coin} is priced at {rate}.": "Los precios en vivo no están disponibles, así que {coin} se valora a {rate}.",
    "This payment link has no receiving address.": "Este enlace de pago no tiene una dirección para recibir el pago.",
    "This payment link carries a malformed address.": "Este enlace de pago tiene una dirección mal escrita.",
    "This payment link was made by a different version of the software.": "Este enlace de pago se hizo con otra versión del programa.",
    "This payment link has no amount.": "Este enlace de pago no tiene monto.",
    "This payment link has an amount that cannot be charged.": "Este enlace de pago tiene un monto que no se puede cobrar.",
    "This payment link is missing its order details.": "A este enlace de pago le faltan los datos del pedido.",
    "This payment link does not say which network it is for.": "Este enlace de pago no dice para qué red es.",
    "This payment link has a damaged deadline.": "Este enlace de pago tiene dañada la fecha límite.",
    "Live prices are unavailable right now. Try again in a moment.":
      "Los precios en vivo no están disponibles ahora mismo. Inténtelo en un momento.",

    "QR image": "Imagen QR",
    "Web page": "Página web",

    "Payment sent": "Pago enviado",
    "Payment seen": "Pago visto",
    "The network has your payment and has not confirmed it yet. This page changes when it does.":
      "La red ya tiene su pago y aún no lo confirma. Esta página cambia cuando lo haga.",
    Transaction: "Transacción",
    "Return to the store": "Volver a la tienda",
    "Stay here": "Quedarse aquí",


    "Payment request": "Solicitud de pago",
    "Pay with": "Pague con",
    "Send exactly this amount": "Envíe exactamente este monto",
    "Scan to open the checkout and choose how you would like to pay.":
      "Escanee para abrir el pago y elegir cómo desea pagar.",
    "Scan with your wallet app. The address and amount fill in automatically.":
      "Escanee con su billetera. La dirección y el monto se completan automáticamente.",
    Network: "Red",
    "Send to": "Enviar a",
    "Token contract": "Contrato del token",
    "Pay before": "Pague antes de",
    "Pay now": "Pagar ahora",
    "Pay in a browser": "Pagar en un navegador",
    "Open the link or scan the code to pay. You choose the coin and network there, and the page shows the exact amount and the address to send it to.":
      "Abra el enlace o escanee el código para pagar. Allí elige la moneda y la red, y la página muestra el monto exacto y la dirección de destino.",
    "This payment link was made for a different network than this page serves, so it cannot be paid here.":
      "Este enlace de pago se creó para una red distinta de la que atiende esta página, así que no se puede pagar aquí.",
    "The payment page could not load its settings. Try again in a moment.":
      "La página de pago no pudo cargar su configuración. Inténtelo de nuevo en un momento.",
    "Checkout":
      "Pago",
    "This payment link has expired. Ask the seller for a new one.":
      "Este enlace de pago venció. Pida uno nuevo al vendedor.",
    "This payment link does not accept any coin this page can take.":
      "Este enlace de pago no acepta ninguna moneda que esta página pueda recibir.",
    "{coin} is not available on {network}. Pick another network.":
      "{coin} no está disponible en {network}. Elija otra red.",
    "Send {coin} on {network} only.":
      "Envíe {coin} solo en {network}.",
    "This address expects the {coin} token at {token}. Any other token, or {coin} on another network, does not reach the seller and usually cannot be recovered.":
      "Esta dirección espera el token {coin} del contrato {token}. Cualquier otro token, o {coin} en otra red, no llega al vendedor y normalmente no se puede recuperar.",
    "{coin} sent on any other network does not reach the seller and usually cannot be recovered.":
      "{coin} enviado en cualquier otra red no llega al vendedor y normalmente no se puede recuperar.",
    "{usd} at {rate} per {coin}. This amount holds for 15 minutes, then it is recalculated.":
      "{usd} a {rate} por {coin}. Este monto se mantiene 15 minutos y después se recalcula.",
    "Follow this address on {explorer}":
      "Seguir esta dirección en {explorer}",
    "Scan with a wallet app":
      "Escanee con una aplicación de billetera",
    "TRON wallets read the address from the code but not the amount. Enter {amount} {coin} yourself.":
      "Las billeteras de TRON leen la dirección del código pero no el monto. Escriba usted {amount} {coin}.",
    "Most wallets fill in the address and amount from the code. Check both against the figures above before you confirm.":
      "La mayoría de las billeteras completan la dirección y el monto a partir del código. Revise ambos con las cifras de arriba antes de confirmar.",
    "Connected":
      "Conectada",
    "Installed":
      "Instalada",
    "Solana is paid by scanning the code or opening it in your wallet app. Phantom, Solflare and most Solana wallets read the amount and the payment reference from it.":
      "Solana se paga escaneando el código o abriéndolo en su aplicación de billetera. Phantom, Solflare y la mayoría de las billeteras de Solana leen de él el monto y la referencia del pago.",
    "No browser wallet for {network} was found in this browser. Use Scan or copy instead, or install a wallet extension and reload.":
      "No se encontró ninguna billetera de navegador para {network}. Use Escanear o copiar, o instale una extensión de billetera y recargue.",
    "You cancelled the request in your wallet.":
      "Canceló la solicitud en su billetera.",
    "Connected {account}":
      "Conectada {account}",
    "Monero payments are private, so this page cannot see yours. The seller's wallet does, usually within minutes of sending.":
      "Los pagos en Monero son privados, así que esta página no puede ver el suyo. La billetera del vendedor sí, normalmente a los pocos minutos de enviarlo.",
    "This link has expired, so it takes no new payments. If you already sent yours, the seller's wallet has it.":
      "Este enlace venció y ya no recibe pagos nuevos. Si ya envió el suyo, la billetera del vendedor lo tiene.",
    "Show the seller that you paid": "Demostrar al vendedor que pagó",
    "Optional. Your Monero wallet has both codes in the details of the payment. They prove this one payment and cannot move your money.":
      "Opcional. Su billetera de Monero muestra los dos códigos en los detalles del pago. Demuestran solo este pago y no pueden mover su dinero.",
    "Transaction ID": "ID de la transacción",
    "Transaction key": "Clave de la transacción",
    "Check my payment": "Revisar mi pago",
    "Checking...": "Revisando...",
    "No Monero node knows that transaction ID yet. Check it, or wait a minute and try again.":
      "Ningún nodo de Monero conoce todavía ese ID. Revíselo o espere un minuto e intente de nuevo.",
    "Those codes do not show a payment to this address. Copy both again from the payment's details.":
      "Esos códigos no muestran un pago a esta dirección. Cópielos otra vez de los detalles del pago.",
    "Monero is not answering right now. Wait a moment and try again.":
      "Monero no responde en este momento. Espere un poco e intente de nuevo.",
    "The transaction key is 64 letters and digits, from 0 to 9 and a to f.":
      "La clave de la transacción tiene 64 letras y números, del 0 al 9 y de la a a la f.",
    "That is not a transaction key.": "Esa no es una clave de transacción.",
    "The seller's Monero address could not be read.": "No se pudo leer la dirección de Monero del vendedor.",
    "Payment proven": "Pago demostrado",
    "The codes show that this payment reached the seller's address. Keep the transaction ID: the seller's wallet has it too.":
      "Los códigos muestran que este pago llegó a la dirección del vendedor. Guarde el ID de la transacción: la billetera del vendedor también lo tiene.",
    "Watching for your payment. This page updates on its own.":
      "Esperando su pago. Esta página se actualiza sola.",
    "Received {arrived} {coin} of {expected}. Send the remaining {remaining} {coin} to the same address.":
      "Recibidos {arrived} {coin} de {expected}. Envíe los {remaining} {coin} restantes a la misma dirección.",
    "Payment received":
      "Pago recibido",
    "This link has expired, so it takes no new payments. If you already sent yours, keep this page open: it keeps watching for 15 more minutes.":
      "Este enlace venció y ya no acepta pagos nuevos. Si ya envió el suyo, mantenga esta página abierta: sigue esperando 15 minutos más.",
    "This payment link has expired and no payment arrived. If you sent one, give the seller your transaction ID.":
      "Este enlace de pago venció y no llegó ningún pago. Si envió uno, dele al vendedor el identificador de su transacción.",
    "Received {arrived} {coin} of {expected}, after the link expired. Contact the seller before sending more.":
      "Recibidos {arrived} {coin} de {expected}, después de que el enlace venció. Contacte al vendedor antes de enviar más.",
    "It arrived after the link expired, so the seller may check the price before confirming.":
      "Llegó después de que el enlace venció, así que el vendedor puede revisar el precio antes de confirmar.",
    "You sent {extra} {coin} more than asked. Ask the seller to send it back, and give them an address you control: a refund to an exchange's sending address can be lost.":
      "Envió {extra} {coin} más de lo pedido. Pídale al vendedor que se lo devuelva y dele una dirección que usted controle: un reembolso a la dirección de envío de un exchange puede perderse.",
    "The payment has reached the seller's address. The seller confirms the order once the network finalises it.":
      "El pago llegó a la dirección del vendedor. El vendedor confirma el pedido cuando la red lo finaliza.",
    "Your wallet sent the payment. This page confirms it as soon as the network shows it.":
      "Su billetera envió el pago. Esta página lo confirma en cuanto la red lo muestre.",
    "Address":
      "Dirección",
    "Returning to the store in {seconds} s":
      "Volviendo a la tienda en {seconds} s",
    "Copied.":
      "Copiado.",
    "Copying failed. Select the text instead.":
      "No se pudo copiar. Seleccione el texto.",
    "This network has no chain id.":
      "Esta red no tiene identificador de cadena.",
    "The wallet is no longer available.":
      "La billetera ya no está disponible.",
    "TronLink is no longer available.":
      "TronLink ya no está disponible.",
    "The wallet did not return a transaction id.":
      "La billetera no devolvió un identificador de transacción.",
    "This wallet holds less than the amount due on TRON.":
      "Esta billetera tiene menos del monto a pagar en TRON.",
    "This amount is too large for a browser wallet.":
      "Este monto es demasiado grande para una billetera de navegador.",
    "No payment request is loaded.":
      "No hay ninguna solicitud de pago cargada.",
    "Bitcoin":
      "Bitcoin",
    "Ether":
      "Ether",
    "USD Coin, stablecoin":
      "USD Coin, moneda estable",
    "Tether, stablecoin":
      "Tether, moneda estable",
    "Test network":
      "Red de pruebas",
    "Opening the payment request...":
      "Abriendo la solicitud de pago...",
    "This payment request cannot be paid":
      "Esta solicitud de pago no se puede pagar",
    "Ask the seller for a new link. Do not send funds to any address that came with a broken or expired link.":
      "Pida un enlace nuevo al vendedor. No envíe fondos a ninguna dirección que venga con un enlace dañado o vencido.",
    "Pick the network your wallet or exchange sends from. A payment on any other network does not reach the seller.":
      "Elija la red desde la que envía su billetera o plataforma de intercambio. Un pago en cualquier otra red no llega al vendedor.",
    "Send the payment":
      "Enviar el pago",
    "Scan or copy":
      "Escanear o copiar",
    "To this address":
      "A esta dirección",
    "Your wallet keeps your keys. It is asked only to send the exact amount above, and you confirm it inside the wallet.":
      "Su billetera conserva sus claves. Solo se le pide enviar el monto exacto de arriba, y usted lo confirma dentro de la billetera.",
    "Change coin or network":
      "Cambiar moneda o red",
    "Save request":
      "Guardar solicitud",
    "PDF":
      "PDF",
    "Payment method":
      "Método de pago",
    "Your wallet is on the wrong network. Switch it to {network} and try again.":
      "Su billetera está en la red equivocada. Cámbiela a {network} e inténtelo de nuevo.",
    "{network} is not set up in your wallet, and adding it was declined.":
      "{network} no está configurada en su billetera, y se rechazó agregarla.",
    "Your wallet is still not on {network}.":
      "Su billetera todavía no está en {network}.",
    "Not enough {coin} in this wallet to cover the payment plus the network fee.":
      "No hay suficiente {coin} en esta billetera para cubrir el pago y la comisión de red.",
    "This wallet holds less than the amount due on {network}.":
      "Esta billetera tiene menos del monto a pagar en {network}.",
    "This wallet has no {coin} on {network} to pay the network fee.":
      "Esta billetera no tiene {coin} en {network} para pagar la comisión de red.",
    "Your TRON wallet is on a different network. Switch TronLink to {network}, then try again.":
      "Su billetera de TRON está en otra red. Cambie TronLink a {network} e inténtelo de nuevo.",
    "Your Bitcoin wallet is on a different network. Switch UniSat to {network} and try again.":
      "Su billetera de Bitcoin está en otra red. Cambie UniSat a {network} e inténtelo de nuevo.",
    "Your Bitcoin wallet is on a different network. Switch it to {network} and try again.":
      "Su billetera de Bitcoin está en otra red. Cámbiela a {network} e inténtelo de nuevo.",
    "Pay by card":
      "Pagar con tarjeta",
    "Card":
      "Tarjeta",
    "Card payment":
      "Pago con tarjeta",
    "Card total":
      "Total con tarjeta",
    "Card, or Apple Pay, Google Pay or PayPal where available":
      "Tarjeta, o Apple Pay, Google Pay o PayPal donde estén disponibles",
    "The card provider shows its own fee, usually 3.5% to 7%, before you pay. With some it is already inside this total.":
      "El proveedor de tarjetas muestra su comisión, normalmente del 3,5 % al 7 %, antes de que pagues. Con algunos ya está incluida en este total.",
    "The card provider may ask you to verify your identity before paying: a photo ID or passport, sometimes a selfie, proof of address, or a national ID or tax number, and may check that your name and billing address match the card. The seller never sees these documents.":
      "El proveedor de tarjetas puede pedirle que verifique su identidad antes de pagar: un documento con foto o pasaporte, a veces una selfie, un comprobante de domicilio o un número de identificación o fiscal, y puede revisar que su nombre y dirección de facturación coincidan con la tarjeta. El vendedor nunca ve estos documentos.",
    "Your email":
      "Su correo electrónico",
    "The card provider sends your receipt here. This page does not keep it.":
      "El proveedor de tarjetas envía su recibo aquí. Esta página no lo guarda.",
    "Continue to card payment":
      "Continuar al pago con tarjeta",
    "Open the card payment page":
      "Abrir la página de pago con tarjeta",
    "You finish on the card provider's secure page, then come back to this one.":
      "Termina en la página segura del proveedor de tarjetas y luego vuelve a esta.",
    "How do you want to pay?":
      "¿Cómo quiere pagar?",
    "From {amount}":
      "Desde {amount}",
    "Includes a {percent}% service fee.":
      "Incluye una comisión de servicio del {percent}%.",
    "The seller covers the service fee.":
      "El vendedor paga la comisión de servicio.",
    "The seller receives it as USDC on Polygon.":
      "El vendedor lo recibe como USDC en Polygon.",
    "Waiting for the card provider to confirm. This page updates on its own.":
      "Esperando la confirmación del proveedor de tarjetas. Esta página se actualiza sola.",
    "The card provider delivered less than the card total. Our support can check why. Your reference is {id}.":
      "El proveedor de tarjetas entregó menos que el total. Nuestro soporte puede revisar por qué. Su referencia es {id}.",
    "The card provider delivered less than the card total. Contact the seller with your order reference.":
      "El proveedor de tarjetas entregó menos que el total. Contacte al vendedor con su referencia de pedido.",
    "That card payment was not completed. You can start a new one.":
      "Ese pago con tarjeta no se completó. Puede iniciar uno nuevo.",
    "Enter your email address. The card provider sends your receipt there.":
      "Escriba su correo electrónico. El proveedor de tarjetas envía su recibo allí.",
    "Your card payment reached the seller as USDC on Polygon. The card provider emails your receipt.":
      "Su pago con tarjeta llegó al vendedor en USDC en Polygon. El proveedor de tarjetas le envía el recibo por correo.",
    "Test, no real money": "Prueba, sin dinero real",
    "Opening the product...": "Abriendo el producto...",
    "This product cannot be opened": "No se puede abrir este producto",
    "Pay": "Pagar",
    "I already paid": "Ya pagué",
    "Your pass": "Su pase",
    "Open it": "Abrir",
    "Paid": "Pagado",
    "Closed": "Cerrado",
    "Finished": "Terminado",
    "Keep it somewhere safe. It opens your purchase on any device, and whoever has it can use it too.":
      "Guárdelo en un lugar seguro. Abre su compra en cualquier dispositivo, y quien lo tenga también puede usarlo.",
    "You pay the seller directly. Payments in crypto cannot be reversed, so any refund comes from the seller. Nobody will ever ask you for a recovery phrase.":
      "Usted paga directamente al vendedor. Los pagos en cripto no se pueden revertir, así que cualquier reembolso lo hace el vendedor. Nadie le pedirá nunca una frase de recuperación.",
    "There was no answer. Check your connection and try again.": "No hubo respuesta. Revise su conexión e intente de nuevo.",
    "Our support switched this shop off. If you paid for something here, write to them.":
      "Nuestro soporte desactivó esta tienda. Si pagó algo aquí, escríbales.",
    "This product does not exist. Check the link with the seller.": "Este producto no existe. Confirme el enlace con el vendedor.",
    "This is no longer for sale. Ask the seller what replaced it.": "Esto ya no está a la venta. Pregunte al vendedor qué lo reemplazó.",
    "Somebody else is paying the seller right now. Try again in a few minutes.":
      "Otra persona está pagando al vendedor en este momento. Intente de nuevo en unos minutos.",
    "You already have payments waiting for this seller. Pay one of them, or try again in half an hour.":
      "Ya tiene pagos pendientes con este vendedor. Pague uno de ellos o intente de nuevo en media hora.",
    "The seller is not taking new customers right now.": "El vendedor no acepta clientes nuevos en este momento.",
    "That pass does not open anything. Check that you copied all of it.": "Ese pase no abre nada. Revise que lo copió completo.",
    "The seller closed this purchase. Ask them why.": "El vendedor cerró esta compra. Pregúntele por qué.",
    "Too many tries. Wait a minute.": "Demasiados intentos. Espere un minuto.",
    "The seller cannot take this payment right now. Nothing was charged. Try again later.":
      "El vendedor no puede recibir este pago en este momento. No se cobró nada. Intente más tarde.",
    "For {count} credits, to use when you want.": "Por {count} créditos, para usar cuando quiera.",
    "For one month. It does not renew by itself.": "Por un mes. No se renueva solo.",
    "For {count} months. It does not renew by itself.": "Por {count} meses. No se renueva solo.",
    "One payment. No account needed.": "Un solo pago. No necesita cuenta.",
    "In {coins}, or by card. The card provider may ask you for an ID.":
      "En {coins}, o con tarjeta. El proveedor de tarjetas puede pedirle un documento de identidad.",
    "In {coins}, or another coin converted for the seller.": "En {coins}, u otra moneda que se convierte para el vendedor.",
    "It is yours": "Es suyo",
    "Your subscription is running": "Su suscripción está activa",
    "Your credits are ready": "Sus créditos están listos",
    "Continue to the payment": "Continuar al pago",
    "You used all your credits": "Usó todos sus créditos",
    "Your subscription ended": "Su suscripción terminó",
    "{count} credits left.": "Le quedan {count} créditos.",
    "It runs until {date}.": "Vence el {date}.",
    "It ended on {date}.": "Terminó el {date}.",
    "Buy more credits": "Comprar más créditos",
    "Add more time": "Agregar más tiempo",
    "Remind me on Telegram before it ends": "Avisarme por Telegram antes de que termine",
    "Tell me on Telegram when it arrives": "Avisarme por Telegram cuando llegue",
    "Telegram is not answering right now. Try again later.": "Telegram no responde en este momento. Intente más tarde.",
    "Payments by":
      "Pagos con",
    "Coin payments go straight to the seller's own wallet, and nobody will ever ask you for a recovery phrase, a private key or a token approval. The seller wrote the details above; check they match what you agreed.":
      "Los pagos con monedas van directamente a la billetera del vendedor, y nadie le pedirá nunca una frase de recuperación, una clave privada ni una aprobación de token. El vendedor escribió los datos de arriba; revise que coincidan con lo acordado.",
    "Pay with another coin":
      "Pagar con otra moneda",
    "Another coin":
      "Otra moneda",
    "Bitcoin, Monero and more, converted for the seller":
      "Bitcoin, Monero y más, convertidos para el vendedor",
    "Costs more on small payments":
      "Cuesta más en pagos pequeños",
    "On a small payment, the conversion is a large part of the cost. If you hold one of the other coins on this page, paying with it costs less.":
      "En un pago pequeño, la conversión es una parte grande del costo. Si tiene una de las otras monedas de esta página, pagar con ella cuesta menos.",
    "Coin you hold":
      "Moneda que tiene",
    "Choose the coin you hold":
      "Elija la moneda que tiene",
    "Search by name or ticker":
      "Busque por nombre o símbolo",
    "No coin matches that search.":
      "Ninguna moneda coincide con la búsqueda.",
    "Choose the coin you hold.":
      "Elija la moneda que tiene.",
    "Refund address":
      "Dirección de reembolso",
    "Your own address for the coin you send. If the conversion fails, your coins go back there.":
      "Su propia dirección para la moneda que envía. Si la conversión falla, sus monedas vuelven allí.",
    "A conversion service changes your coin into the one the seller asked for and sends it to the seller's address. It holds your coins only for the minutes this takes. The amount includes its costs, and part of its fee goes to Critorino.":
      "Un servicio de conversión cambia su moneda por la que pidió el vendedor y la envía a la dirección del vendedor. Solo retiene sus monedas durante los minutos que tarda. El monto incluye sus costos, y parte de su comisión va a Critorino.",
    "Most conversions need no account and no ID. The service screens every transaction, and if its checks flag one it may ask you for a photo ID, a selfie or where the funds came from before finishing; your coins wait or are refunded. The seller never sees these documents.":
      "La mayoría de las conversiones no piden cuenta ni identificación. El servicio revisa cada transacción y, si sus controles marcan una, puede pedirle un documento de identidad, una selfie o el origen de los fondos antes de terminar; sus monedas esperan o se le devuelven. El vendedor nunca ve estos documentos.",
    "Get the payment address":
      "Obtener la dirección de pago",
    "Start a new conversion":
      "Iniciar una nueva conversión",
    "Getting a price...":
      "Obteniendo un precio...",
    "You send {pay} {ticker}. The seller receives {receive} {coin} on {network}.":
      "Usted envía {pay} {ticker}. El vendedor recibe {receive} {coin} en {network}.",
    "Send {amount} {ticker} on {network} within {minutes} minutes. Sending a different coin or amount can delay or lose the payment.":
      "Envíe {amount} {ticker} en {network} dentro de {minutes} minutos. Enviar otra moneda u otro monto puede retrasar o perder el pago.",
    "Waiting for your payment. This page checks every 30 seconds.":
      "Esperando su pago. Esta página revisa cada 30 segundos.",
    "Your payment arrived. Waiting for it to confirm on its network.":
      "Su pago llegó. Esperando su confirmación en la red.",
    "Converting and sending to the seller.":
      "Convirtiendo y enviando al vendedor.",
    "This conversion expired before a payment arrived. If you already sent it, it is returned to your refund address.":
      "Esta conversión venció antes de que llegara un pago. Si ya lo envió, se devuelve a su dirección de reembolso.",
    "The conversion could not finish, so your coins were sent back to your refund address.":
      "La conversión no pudo terminar, así que sus monedas se devolvieron a su dirección de reembolso.",
    "The conversion needs a manual check. Keep this page and contact the seller with your order reference.":
      "La conversión necesita una revisión manual. Conserve esta página y contacte al vendedor con su referencia de pedido.",
    "The conversion is on hold for a manual check. The seller cannot see it; our support can. Your reference is {id}.":
      "La conversión está en espera de una revisión manual. El vendedor no puede verla; nuestro soporte sí. Su referencia es {id}.",
    "Get help with this payment": "Pedir ayuda con este pago",
    Help: "Ayuda",
    Terms: "Términos",
    Privacy: "Privacidad",
    "Your coins were converted and the seller received {coin} on {network}.":
      "Sus monedas se convirtieron y el vendedor recibió {coin} en {network}.",
    "Conversion":
      "Conversión",
    "Enter a refund address for the coin you send, so a failed conversion can be returned.":
      "Escriba una dirección de reembolso para la moneda que envía, para poder devolverla si la conversión falla.",
  },
};

export function normaliseLocale(value: unknown): Exclude<Locale, "en"> | null {
  const tag = String(value ?? "").trim().toLowerCase();
  if (!tag) return null;
  const base = tag.split(/[-_]/)[0] ?? "";
  return (SUPPORTED_LOCALES as readonly string[]).includes(base) ? (base as Exclude<Locale, "en">) : null;
}

export function resolveLocale(payloadLocale: unknown, navigatorLanguages: readonly string[] = []): Locale {
  const pinned = normaliseLocale(payloadLocale);
  if (pinned) return pinned;
  for (const candidate of navigatorLanguages) {
    const found = normaliseLocale(candidate);
    if (found) return found;
  }
  return "en";
}

/** Without a country, Spanish is written the way most of Latin America writes it. */
const COMMON_FORM: Record<Locale, string> = { en: "en-US", es: "es-419" };

/** How amounts and dates are written: the customer's own country, when their browser names one in the page's language. */
export function formatLocale(locale: Locale, navigatorLanguages: readonly string[] = []): string {
  if (locale === "en") return COMMON_FORM.en;
  return navigatorLanguages.find((tag) => new RegExp(`^${locale}-(?:[a-z]{2}|\\d{3})$`, "i").test(tag)) ?? COMMON_FORM[locale];
}

export function createTranslator(locale: Locale): Translate {
  if (locale === "en") return (text) => text;
  const dictionary = STRINGS[locale];
  return (text) => dictionary[text] ?? text;
}

export function dictionaryEntries(locale: Exclude<Locale, "en">): [string, string][] {
  return Object.entries(STRINGS[locale]);
}
