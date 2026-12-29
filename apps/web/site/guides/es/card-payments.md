# Qué pasa cuando tu cliente paga con tarjeta

Paga en la página de un proveedor de tarjetas con licencia. El proveedor convierte el pago a USDC, y llega a tu propia
dirección de Polygon. Tú no abres cuenta ni muestras identificación. Tu cliente quizá tenga que hacerlo.

## Paso a paso

1. **Elige Tarjeta en tu página de pago.** Ve el total, quién cubre la comisión de servicio y un aviso sobre la
   verificación de identidad.
2. **Pasa a la página del proveedor de tarjetas.** Lleva el nombre del proveedor y pide un correo para el recibo.
3. **El proveedor puede verificar quién es.** Eso ocurre antes de que se mueva el dinero.
4. **Paga.** El proveedor muestra antes su comisión, normalmente del 3.5% al 7%. Algunos la suman al total y otros la
   descuentan de él.
5. **El USDC llega a tu dirección.** La comisión de servicio se descuenta en el camino, así que nadie te cobra después.

La página muestra entonces "Pago recibido". En un pedido de US$100 recibes US$94.00 si cubres la comisión de servicio. Si la
cubre tu cliente, se le cobran US$106.39 y tú recibes US$100.00.

Esas cifras son con proveedores que suman su comisión. Cuando el proveedor la descuenta, llega menos. El 24 de diciembre
de 2026 uno de ellos se quedó con el 3.5% de un pago de US$100 y otro con el 6.8%: de un pedido de US$100 que cubres tú
recibirías unos US$90.70 o US$87.60. El pago cuenta igual como completo.

Algunos proveedores dejan que el comprador cambie el monto en su página. Si alguien paga menos, el pedido aparece como
pago incompleto y no se entrega nada. El dinero te llega igual.

## Qué puede pedir el proveedor

Un documento con foto o pasaporte, una selfie, un comprobante de domicilio, o un número de identificación nacional o
tributaria. También puede comprobar que el nombre y la dirección coincidan con los de la tarjeta. Depende del proveedor,
del país y del monto.

Ni tú ni Critorino ven esos documentos. No podemos aprobar una verificación, acelerarla ni cambiar su resultado.

Avísales a tus clientes antes de que lleguen a la página de pago. Basta una línea:

> Los pagos con tarjeta los procesa un proveedor con licencia, que puede pedir tu identificación.

## Por qué puede fallar un pago con tarjeta

- **El monto es muy bajo.** El mínimo va de US$2 a US$20 o más, según el país del cliente. La página se lo dice, y todavía
  puede pagar en cripto.
- **Su banco dice que no.** Algunos bancos bloquean los pagos con tarjeta relacionados con cripto.
- **Su banco lo toma como avance de efectivo.** [La mayoría de los bancos emisores](https://www.bankrate.com/credit-cards/rewards/buying-cryptocurrency-with-credit-card/)
  de tarjetas de crédito que permiten estos pagos los cobran así, con comisión e intereses desde el primer día. Con una
  tarjeta débito no pasa.
- **Se detiene en la verificación.** Algunas personas lo harán. Deja cripto en el mismo enlace para que tengan otra
  forma de pagar.
- **Se va a la mitad.** Un pago con tarjeta sin terminar se cierra a las 24 horas, y no se cobró nada. Puede empezar de
  nuevo desde el mismo enlace.

## Después de cobrar

- **No te llegan contracargos.** Lo que recibiste es una transferencia en blockchain, y nadie puede quitártela.
- **Los reembolsos los envías tú**, y las comisiones ya pagadas no vuelven. Quien pagó con tarjeta puede no tener
  billetera, así que decide cómo le devolverías el dinero antes de vender.
- **USDC no es dinero en tu banco.** Para pasarlo a tu moneda usas una casa de cambio de cripto, y ella te pedirá la
  identificación *a ti*.

## Actívalo

En la [página de cobro](/request), marca "Aceptar también tarjetas". O escríbelo en el enlace, con una dirección de
Polygon:

```
%SITE_URL%/pay#to=polygon:0xYourAddress&amount=49.00&name=Your%20Shop&card=seller
```

`card=seller` significa que tú cubres la comisión de servicio. `card=customer` la suma al total. Un total más alto en el
último paso hace que algunas personas no paguen, así que si lo eliges, dilo antes de la página de pago.

## Cuándo la tarjeta aquí no te conviene

- Vendes una suscripción. Tu cliente tiene que aprobar cada pago.
- Vendes por unos pocos dólares. En muchos países el mínimo es más alto que tu precio.
- Tus clientes esperan pagar con un toque. Verificar la identidad en el primer pago es más lento que un formulario de
  tarjeta normal.
