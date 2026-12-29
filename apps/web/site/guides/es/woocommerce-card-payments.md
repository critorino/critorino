# Recibe tarjetas en WooCommerce y cobra en USDC

Tu cliente paga con tarjeta en la página de un proveedor con licencia, y a tu propia dirección de Polygon llega USDC. La tienda no
abre una cuenta de comercio ni muestra documentos. A cambio, cuesta más que un procesador de tarjetas normal, y a tu cliente pueden
pedirle una identificación.

## Cuándo vale la pena

| Tu tienda | Lo que más te conviene |
|---|---|
| Está en un país que acepta tu procesador de tarjetas | Ese procesador. Cuesta menos y el cliente paga en un paso |
| Está donde no lo acepta: WooPayments [no incluye](https://woocommerce.com/document/woopayments/compatibility/countries/) Argentina, Brasil, Chile, Colombia, México ni Perú | Esto, o un procesador local |
| Ya acepta cripto, y algunos clientes solo tienen tarjeta | Esto, en la misma página de pago |
| Vende por menos de unos $20 | Solo cripto. En muchos países el mínimo con tarjeta es más alto |

## Cuánto cuesta un pedido de $100

| | WooPayments, tienda en Estados Unidos | Tarjeta con Critorino |
|---|---|---|
| A tu cliente le cobran | $100.00 | $100.00, más el 3.5% a 7% del proveedor |
| Recibes | $96.80 | $94.00 |
| Llega | A tu cuenta bancaria | Como USDC, a tu billetera |
| Si el cliente disputa el pago | Te retiran los $100.00 y una comisión de $15.00 mientras se decide | No te retiran nada |
| Quién muestra su identificación | Tú, para abrir la cuenta | El cliente, si el proveedor la pide |

Algunos proveedores de tarjetas descuentan su comisión del pago en vez de sumarla. En ese caso recibes entre 3.5% y 7% menos
([lo que vimos](/guides/card-payments#step-by-step)).

## Actívalo

1. [Instala el plugin](/guides/woocommerce-crypto-payments#set-it-up), si aún no lo tienes.
2. En **WooCommerce, Ajustes, Pagos, Critorino**, pega tu dirección o tu clave pública en el primer campo, el de Ethereum y
   Polygon. Ahí llegan las ventas con tarjeta.
3. En **Tarjetas**, elige quién paga la comisión de servicio: tú o el cliente.
4. Guarda. La página de pago ahora ofrece tarjeta junto a las monedas, y avisa que el proveedor puede pedir una identificación.

Para recibir USDC en Polygon necesitas una billetera que controles tú. Si usas la cuenta de un exchange, revisa antes que acepte USDC en
esa red.

## Avísales a tus clientes

Una línea en la página del producto o en el carrito evita casi todas las sorpresas:

> Los pagos con tarjeta los maneja un proveedor con licencia, que puede pedirte una identificación.

Si la comisión la paga el cliente, dilo también antes de llegar al pago. Un total que sube en el último paso hace perder ventas.

## Qué esperar

- **Algunas personas se irán cuando les pidan la identificación.** Deja cripto activo para que tengan otra forma de pagar.
- **Algunos bancos rechazan** los pagos con tarjeta relacionados con cripto, o los tratan como un avance en efectivo. Con una
  tarjeta débito ese cargo no existe.
- **Los reembolsos los envías tú**, en cripto. Decide cómo antes de vender.
- **Las tarjetas solo funcionan con pagos reales.** Con el plugin en modo de prueba no aparecen.

Lo que vendes tiene que ser legal donde están tú y tu cliente, y permitido por nuestras reglas de
[uso aceptable](/acceptable-use) y por las del proveedor de tarjetas.

## Fuentes

Leídas el 27 de diciembre de 2026: [países](https://woocommerce.com/document/woopayments/compatibility/countries/),
[comisiones](https://woocommerce.com/document/woopayments/fees-and-debits/fees/) (2.9% + $0.30 con una tarjeta de Estados Unidos) y
[disputas](https://woocommerce.com/document/woopayments/fraud-and-disputes/managing-disputes/) de WooPayments. Nuestras cifras están en
[comisiones y límites](/guides/fees-and-limits).
