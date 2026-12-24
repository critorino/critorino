# Pagos en cripto en tu propio servidor: cinco programas comparados

Los cinco son gratis, de código abierto y dejan el dinero en tu propia billetera. Elige BTCPay Server para Bitcoin y
Lightning, SHKeeper o Bitcart para muchas monedas en un servidor que las vigila por ti, y Critorino si quieres enlaces de pago en
varias redes casi sin mantenimiento. Critorino es nuestro, así que compara la tabla con las páginas de cada proyecto, enlazadas abajo.

## Lado a lado

| | BTCPay Server | Bitcart | SHKeeper | DV.net | Critorino |
|---|---|---|---|---|---|
| Su punto fuerte | Bitcoin y Lightning | La lista más larga de monedas | USDT y USDC en muchas redes | Trabajar con cuentas en casas de cambio | Enlaces de pago sin nodo, base de datos ni claves en el servidor |
| USDT | Con un complemento: TRON, Ethereum, Polygon | Sí, agregando el contrato del token | Sí, en ocho redes | Sus páginas no lo dicen | TRON, Ethereum, BNB Smart Chain, Solana |
| Monero | Complemento de la comunidad | Sí | Sí | Planeado | Sí. Tu consola ve los pagos; gastas desde una billetera de Monero |
| Servidor que pide | 2 núcleos, 4 GB de memoria, 50 GB, solo para Bitcoin | 1 GB de memoria, 10 GB de disco | 2 núcleos, 6 GB de memoria, 20 GB | 4 núcleos, 4 GB de memoria, 30 GB | Cualquiera. El programa usa unos 10 MB de memoria |
| Complementos para tiendas | WooCommerce, Shopify | WooCommerce | WooCommerce, WHMCS, OpenCart, PrestaShop | Librerías de código | <!--api-->WooCommerce, con nuestra API de pagos<!--/api--><!--noapi-->Todavía ninguno: el enlace va en el pago manual de la tienda<!--/noapi--> |
| Le avisa a tu servidor cuando pagan | Sí | Sí | Sí | Sí | No desde tu propia copia<!--api-->. La [API de pagos](/api) sí<!--/api--> |
| Licencia | MIT | MIT | GPL-3.0 | MIT | MIT |

## Elige según lo que necesitas

- **Bitcoin y Lightning:** BTCPay Server. Bitcoin es lo único en lo que se enfoca su equipo, y todo está documentado.
- **Que tu tienda marque sola los pedidos como pagados:** BTCPay Server, Bitcart o SHKeeper, con sus complementos<!--api-->, o nuestro
  [plugin para WooCommerce](/integrations) si no te importa que use nuestro servicio<!--/api-->.
- **Monero:** Bitcart o SHKeeper si tu tienda debe enterarse sola. Critorino si te basta con ver cada pago en tu propia consola: no necesita un nodo de Monero.
- **Facturas, un botón de pago, una venta por chat:** Critorino. Un enlace no necesita servidor, y tener tu propia copia es
  un solo programa pequeño.
- **Clientes que quieren pagar con tarjeta:** Critorino, en el mismo enlace, por una comisión de servicio. El proveedor de tarjetas puede
  pedirle identificación al cliente.

## Lo que no tenemos

- **Lightning.**
- **Un complemento de tienda que funcione con tu propia copia.**<!--api--> El nuestro usa la API de pagos.<!--/api-->
- **Años de uso.** Es un proyecto nuevo y ninguna empresa externa lo ha auditado. El código es público y el servidor nunca
  tiene una clave, así que quien entre a él no puede mover tu dinero.

## Qué revisar en cualquiera

- **Dónde están las claves.** Un programa que solo recibe necesita tu clave pública o tus direcciones. Si te pide la frase de
  recuperación para aceptar pagos, averigua por qué antes de escribirla.
- **Qué revela la clave pública.** Quien la tenga ve todos los pagos que recibiste con ella. Protege el servidor que la
  guarda.
- **Quién lo actualiza.** Mira la fecha del último cambio en su repositorio.
- **Qué pasa con un pago equivocado.** De menos, tarde o por otra red: lee cómo lo maneja cada uno.

[Cómo tener tu propia copia de Critorino](/open-source).

## Fuentes

Leídas el 22 de diciembre de 2026, las páginas de cada proyecto: los
[tamaños de servidor](https://docs.btcpayserver.org/Docker/specs/), las [monedas](https://docs.btcpayserver.org/FAQ/Altcoin/) y los
[complementos](https://plugin-builder.btcpayserver.org/public/plugins) de BTCPay Server; las
[monedas](https://bitcart.ai/coins) y los [requisitos](https://docs.bitcart.ai/deployment) de Bitcart;
[SHKeeper](https://shkeeper.io/) y sus [requisitos](https://shkeeper.io/kb/requirements/server-requirements-for-integration);
y los [repositorios de DV.net](https://github.com/dv-net).
