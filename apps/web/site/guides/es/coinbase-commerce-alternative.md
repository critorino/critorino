# Una alternativa a Coinbase Commerce donde el dinero lo tienes tú

Coinbase Commerce cerró el 31 de marzo de 2026. Su sucesor guarda tu dinero en una cuenta de Coinbase y acepta empresas de
Estados Unidos y Singapur. Con Critorino, los pagos van a una billetera que solo tú controlas, desde cualquier país y sin
cuenta.

## Lado a lado

| | Coinbase Commerce, hasta marzo de 2026 | Coinbase Business | Critorino |
|---|---|---|---|
| Quién tiene el dinero | Tú | Coinbase | Tú |
| Quién puede usarlo | Abierto en todo el mundo | Empresas de Estados Unidos y Singapur | Cualquiera |
| Qué muestra quien vende | Sin verificación de la empresa | Se verifica a la empresa y a sus dueños | Nada |
| Comisión por un pago en cripto | 1% | 1% | 0% |
| Página de pago incluida | Sí | Sí | Sí |

## Qué funciona distinto

- **El enlace es el pedido.** Con nosotros no hay un panel. Para ver todos tus pedidos en un solo lugar, usa la
  [consola](/open-source) gratis<!--api--> o la [API de pagos](/api)<!--/api-->.
- **Tú eliges las direcciones.** Commerce creaba una para cada pedido. Aquí das una dirección por pedido abierto, o la
  consola lo hace por ti.
- **Monedas:** BTC, ETH, BNB, SOL, USDC, USDT y XMR. Tus clientes también pueden pagar con otras, y tú recibes USDT.
- **Tarjetas:** son una opción del mismo enlace, por una comisión de servicio. El proveedor de tarjetas puede pedirle
  identificación a tu cliente.
- **Los reembolsos** son pagos que envías de vuelta, igual que antes.
<!--api-->- **Webhooks:** la [API de pagos](/api) llama a tu servidor cuando llega el dinero. Una clave no necesita cuenta.
<!--/api-->
## Múdate en tres pasos

1. **Elige la billetera que recibirá el dinero.** Una de la que tengas la frase de recuperación, no una cuenta en una casa
   de cambio.
2. **Haz un enlace** en la [página de cobro](/request) y págalo tú con un monto pequeño.
3. **Reemplaza el botón viejo.** Si tu código crea los pedidos, arma el enlace ahí:
   [cada campo está documentado](/developers).

Si todavía tienes dinero en una billetera vieja de Commerce, la controla su frase de recuperación. Nunca escribas esa frase
en un sitio web, te la pida quien te la pida.

## Cuándo te conviene otra cosa

- **BTCPay Server**: gratis y de código abierto, para quien quiere tener su propio servidor y recibe sobre todo Bitcoin.
- **CoinGate**: paga en euros, libras o dólares a un banco. Verifica tu empresa y cobra 1%.
- **Coinbase Business**: si tu empresa está en Estados Unidos o Singapur y quieres que Coinbase guarde el dinero.

## Fuentes

Leídas el 22 de diciembre de 2026: las páginas de Coinbase sobre [la salida de Commerce](https://help.coinbase.com/en/transitioning-from-coinbase-commerce-to-coinbase-business)
y [Coinbase Business](https://www.coinbase.com/business), [BTCPay Server](https://btcpayserver.org/) y los
[precios](https://coingate.com/pricing) de CoinGate.
