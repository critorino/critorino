# Recibe USDT en tu página web

Pon un enlace de pago detrás de un botón. Tu cliente envía USDT desde su billetera a tu dirección, y la página le avisa
cuando llega. Solo necesitas una billetera: sin cuenta, sin programar y sin mensualidad.

```html
<a href="https://critorino.com/pay#to=tron:YOUR_TRON_ADDRESS&coin=USDT&amount=25.00&name=Acme">Pay with USDT</a>
```

Hazlo sin escribirlo en la [página de cobro](/request): pega tu dirección, elige USDT y pon el precio.

## Elige primero la red

USDT existe en muchas blockchains, y un cliente que lo envía por la equivocada puede perderlo. Un enlace de Critorino dice
la red, muestra solo direcciones de esa red y acepta USDT en estas cuatro:

| Red | Tu dirección empieza por | Lo que paga el cliente por enviar |
|---|---|---|
| TRON (TRC-20) | `T` | Unos 6.4 TRX. Unos 13 TRX si tu dirección nunca ha tenido USDT |
| Ethereum (ERC-20) | `0x` | Cambia cada minuto. Su billetera lo muestra antes |
| BNB Smart Chain (BEP-20) | `0x` | Un poco de BNB |
| Solana (SPL) | Letras y números, sin `0x` | Un poco de SOL |

Las cifras de TRON son para quien no tiene TRX en stake, que es casi todo el mundo. Quien envía desde una casa de cambio
paga la comisión de retiro de esa casa. Si tus clientes viven en lugares distintos, pon dos redes en el mismo enlace y deja que cada
uno elija.

## Tres errores que cuestan dinero

- **Una billetera sin saldo para comisiones.** Para enviar tu USDT después necesitas la moneda de la red: TRX en TRON,
  ETH en Ethereum. Deja un poco ahí, o el USDT no se mueve hasta que la tengas.
- **Una dirección para dos pedidos abiertos.** No sabrías quién pagó. Usa una dirección nueva para cada pedido que siga
  abierto. En Solana no hace falta: cada enlace lleva su propia referencia.
- **Confiar en una captura de pantalla.** Mira tu dirección en la blockchain, o deja que lo haga la [consola](/open-source).

## Lo que debes saber del USDT

Tether, la empresa que lo emite, puede congelar USDT en cualquier dirección, y sus términos lo dicen. A una tienda rara vez
le pasa, pero significa que USDT no es como Bitcoin, donde nadie puede hacerlo. Circle puede bloquear USDC igual.

Un USDT busca valer un dólar. En la mayoría de los países igual tienes que declararlo como ingreso.

## Preguntas frecuentes

**¿Cobran comisión?** Critorino no, en un pago directo en cripto. Tu cliente paga la comisión de la red.
[Todas las comisiones](/guides/fees-and-limits).

**¿Y si mi cliente tiene Bitcoin u otra moneda?** Si tu enlace tiene una dirección de TRON o Ethereum, puede pagar con ella
y tú recibes USDT. El costo de la conversión va dentro del monto que ve.

**¿Puede pagar con tarjeta?** Si lo activas. Tú recibes USDC en Polygon, y el proveedor de tarjetas puede pedirle
identificación a tu cliente. [Cómo funcionan los pagos con tarjeta](/guides/card-payments).

**¿Funciona con WooCommerce o Shopify?** Sí, con un enlace. [Los pasos para cada uno](/integrations).

## Fuentes

Leídas el 22 de diciembre de 2026: las [redes compatibles](https://tether.to/en/supported-protocols/) y los
[términos](https://tether.to/en/legal/) de Tether, los [términos de USDC](https://www.circle.com/legal/usdc-terms) de Circle, y las páginas de TRON sobre
[lo que usa un envío de USDT](https://developers.tron.network/docs/smart-contract-errors) y
[lo que cuesta](https://developers.tron.network/docs/paying-for-resources).
