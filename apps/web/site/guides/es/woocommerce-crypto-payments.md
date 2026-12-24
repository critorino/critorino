# Acepta cripto en WooCommerce

Instala el plugin gratis de Critorino y pega la clave pública de tu billetera. Tus clientes eligen cripto al pagar y pagan desde
su propia billetera, el dinero llega directo a la tuya y el pedido pasa solo a "procesando". La tienda no abre ninguna
cuenta ni muestra documentos.

Acepta BTC, ETH, BNB, SOL, USDC y USDT. Los pagos directos en cripto no tienen comisión de Critorino.

## Instálalo

Necesitas WordPress 6.5 o posterior, PHP 8 y WooCommerce.

1. Descarga `critorino-woocommerce-<version>.zip` de la [última versión](https://github.com/critorino/critorino/releases/latest).
2. En WordPress, abre **Plugins, Añadir plugin, Subir**, elige el archivo y actívalo.
3. Abre **WooCommerce, Ajustes, Pagos, Critorino** y enciéndelo.
4. Pega la clave pública extendida de tu billetera (`xpub`, o `zpub` para Bitcoin) o tus direcciones para recibir. Si tus
   precios no están en dólares, escribe cuánto vale un dólar en tu moneda.
5. Guarda y compra algo barato en tu propia tienda para probarlo.

Funciona con el pago por bloques y con el clásico, en español y en inglés. El código es abierto, con licencia MIT.

## ¿Clave pública o direcciones?

| | Clave pública | Direcciones |
|---|---|---|
| Clientes que pueden pagar a la vez | Los que quieras | Uno por dirección |
| Qué puede ver el servicio | Todos los pagos a esa cuenta | Solo esas direcciones |
| ¿Puede gastar tu dinero? | No | No |

Nunca pegues una frase de recuperación ni una clave privada. El plugin la rechaza antes de guardarla, y nadie de Critorino te la pide.

## Qué pasa con cada pedido

| El cliente | El pedido |
|---|---|
| Paga el monto correcto | Pasa a "procesando", casi siempre en uno o dos minutos. Con Bitcoin tarda diez o más |
| Paga de menos, o tarde | Queda en espera, con una nota que dice cuánto llegó. Tú decides |
| Paga de más | Sigue adelante, y la nota lo dice |
| Nunca paga | Queda sin pagar. No se cobró nada |

## Qué no hace

- **Cobrar por su cuenta.** Un pago en cripto lo envía su dueño cada vez, así que no sirve para suscripciones
  automáticas. Para venderlas, [cada cliente paga para renovar](/guides/subscriptions-and-credits).
- **Deshacer un pago.** Para devolver dinero, pídele una dirección al cliente y envíalo desde tu billetera. La dirección de donde
  llegó puede ser de un exchange.
- **Decirnos quién compró.** Envía el número del pedido, su total en dólares y la dirección de su página de "pedido recibido". El
  nombre, el correo, la dirección y los productos de tu cliente se quedan en tu tienda.

## Preguntas frecuentes

**¿También pueden pagar con tarjeta?** Si lo activas. Recibes USDC en Polygon, con una comisión de servicio por cada pago
con tarjeta, y el proveedor de tarjetas puede pedirle identificación a tu cliente. [Cómo funciona](/guides/card-payments).

**¿Y si un cliente tiene otra moneda?** Si en tus ajustes hay una dirección de TRON o Ethereum, puede pagar con Monero, Litecoin y otras,
y tú recibes USDT.

**¿Puedo hacerlo sin el plugin?** Sí, con un método de pago manual que muestra un enlace de pago.
[Los pasos y el código](/integrations#4-store-platforms).

**¿Y Shopify?** La misma página tiene los pasos.

## Fuentes

El [readme y el código del plugin](https://github.com/critorino/critorino/tree/main/integrations/woocommerce), leídos el 24 de diciembre de 2026.
