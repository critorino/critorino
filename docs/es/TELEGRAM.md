# Bot de Telegram para comprar, cambiar y cobrar en cripto

Compra cripto con tarjeta, cambia una moneda por otra o pide un pago dentro de cualquier chat de Telegram. No abres una
cuenta. Lo que te pagan va directo a tu billetera; el bot nunca lo tiene.

| En el bot | ¿Te piden un documento? |
|---|---|
| Comprar cripto con tarjeta | El proveedor de tarjetas puede pedírtelo, así que no cuentes con comprar sin KYC |
| Cambiar una moneda por otra | Normalmente no. Si un cambio queda marcado en la revisión, pueden pedírtelo |
| Cobrar en cripto | No |
| Cobrar con tarjeta | A ti no. El proveedor puede pedírselo a tu cliente |

El bot y el grupo oficiales están enlazados en la [página de soporte](/support). Cualquier otra cuenta que
use nuestro nombre no somos nosotros.

## Pide un pago

1. Abre el bot y envía un monto: `25` en dólares, o `40 USDC` en una moneda.
2. La primera vez, pega la dirección de tu billetera. Funcionan direcciones de Bitcoin, Ethereum y
   similares (`0x...`), TRON y Solana, y puedes guardar varias.
3. Recibes un mensaje con el monto, un número de pedido, un código QR y un botón por moneda. Reenvíalo, o
   toca Compartir para ponerlo en cualquier chat.

No tienes que salir de la conversación. En cualquier chat, escribe el nombre del bot y un monto, `@nombre 25`, y toca el cobro
que aparece encima del teclado: queda en ese chat, aunque el bot no sea miembro. En un grupo donde sí lo sea, `/charge 25` hace lo
mismo. En ambos casos el dinero va a la billetera de quien lo pidió.

Un cobro queda abierto tres horas. Una dirección tiene un solo cobro abierto a la vez, porque dos pagos a
la misma dirección no se podrían distinguir. Agrega más billeteras para tener más cobros abiertos.

## Vende una suscripción, créditos o un archivo

Toca **Mis productos** y luego **Producto nuevo**. El bot te pregunta el nombre, el precio, cómo se paga (una
vez, por mes, por año o un paquete de créditos) y qué entregar: un enlace, un código o un texto. Recibes
una página para compartir. La página cobra y entrega lo que escribiste.

- El bot te escribe con cada venta y muestra tus clientes con su fecha o los créditos que les quedan.
- **¿Esta persona pagó?** Pega el pase que te muestre y el bot responde.
- Cada pago compra sus meses y nada se cobra solo. Tus primeros 10 clientes con suscripción o créditos son gratis; una
  licencia quita ese límite.

**Si compraste algo**, la página de tu compra tiene un botón para recibir avisos por Telegram. El bot te dice
cuándo llega un pago y, tres días antes de que se acabe tu tiempo, te avisa con un botón para pagar más.

## Qué te avisa el bot

Te escribe cuando el dinero está llegando y cuando se confirma, y también cuando un pago llegó incompleto,
de más, tarde o no llegó. Revisa más o menos una vez por minuto. **Mis cobros** también te envía un mes de
cobros como archivo para una hoja de cálculo.

## Comprar cripto, cambiar y aceptar tarjetas

El servicio de cambio decide qué países y personas acepta, y puede retener una operación mientras la revisa.

- **Cambiar monedas.** Ves el estimado con todas las comisiones ya descontadas, y un botón que las muestra.
  Das la dirección que recibe las monedas y otra para un reembolso, y recibes una dirección de depósito. La
  mayoría de los cambios no piden documento; si uno queda marcado en la revisión, pueden pedirlo.
- **Comprar cripto con tarjeta.** Ves primero el estimado y sus comisiones, y terminas en la página del proveedor de tarjetas,
  que puede pedirte un documento con foto o pasaporte, una selfie, un comprobante de domicilio o un número
  de identificación o fiscal.
- **Aceptar tarjetas.** Desactivado hasta que lo actives, con el botón bajo un cobro o en Ajustes. Recibes USDC en Polygon, menos una
  comisión de servicio del 5 al 10%. El proveedor puede pedirle un documento a tu cliente, nunca a ti.

Pagar y cobrar en cripto no cuesta nada aparte de la comisión de la red.

## Avisos de pagos hechos con la API

`POST /api/v1/telegram` con tu clave de API devuelve un enlace que sirve una vez, durante diez minutos.
Ábrelo en la cuenta de Telegram que deba recibir los avisos de esa clave. Solo agrega avisos: no puede
cambiar la clave, y los cobros hechos en el chat siguen llegando a las billeteras del chat.

Un agente de IA que tenga tu clave puede pedirte que pagues algo. El bot muestra el motivo, el monto y quién
recibe el dinero, y tú decides. No puede pagar por ti.

## Qué guarda

Los chats de Telegram con bots no están cifrados de extremo a extremo, así que Telegram y el bot ven lo que
se escribe ahí: direcciones, montos y números de pedido. El bot guarda el número del chat, sus ajustes, las
billeteras que guardes, tus cobros, tus productos con sus clientes y lo que pediste que te recuerde. El número
del chat, los pasos sin terminar y lo que entrega un producto van cifrados. Los cobros
terminados se borran a los 30 días, y un chat que nadie usa en un año se borra entero, salvo que sus clientes
todavía tengan tiempo. En Ajustes hay un botón que borra todo de una vez. La [página de cobro](/request) no guarda nada, si prefieres eso.

## Cuídate

- Nunca pedimos tu frase de recuperación ni una clave privada, en ningún chat. El bot borra un mensaje que
  parezca una y te dice que muevas tu dinero.
- Nuestro equipo nunca te escribe primero.
- Antes de enviar o comprar, revisa que la dirección que aparece sea la tuya.
