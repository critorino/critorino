# ¿Es seguro Critorino?

Un pago directo en cripto va de la billetera de tu cliente a la tuya, así que con nosotros no hay un saldo que se pueda congelar
o perder. Los riesgos que quedan son una dirección equivocada, una copia falsa de este sitio y una frase de recuperación
perdida. Aquí está cómo revisar cada uno, y qué no ha revisado nadie todavía.

## Quién toca el dinero

| Cómo paga el cliente | Quién tiene el dinero en el camino |
|---|---|
| Con la moneda que pediste | Nadie. Va de su billetera a la tuya |
| Con otra moneda | Un servicio de conversión, durante los minutos que tarda |
| Con tarjeta | Un proveedor de tarjetas con licencia, hasta que envía USDC a tu dirección |

Nunca tenemos tu frase de recuperación ni tus claves privadas, así que no podemos mover tu dinero. Tampoco podemos
recuperarlo.

## Revísalo tú en diez minutos

1. **Págate primero.** Crea un [enlace](/request), págalo con un monto pequeño y mira cómo llega a tu billetera.
2. **Compara la dirección.** La de la página de pago tiene que ser la de tu billetera. Revisa los seis primeros caracteres y
   los seis últimos.
3. **Lee el enlace.** Lo que va después de `#` es el pedido, con tu dirección a la vista.
4. **Lee el código.** Es [público](https://github.com/critorino/critorino), con licencia MIT. Un asistente de IA puede leerlo
   contigo: pregúntale dónde podría irse un pago a otra dirección.
5. **Revisa lo que descargas.** La suma de cada archivo está en la página de la versión, y
   [la guía](https://github.com/critorino/critorino/blob/main/docs/RELEASES.md#check-a-download) dice cómo compararla.

## Qué te pedimos y qué no te pedimos nunca

| | |
|---|---|
| Para recibir pagos | La dirección de tu billetera, o su clave pública. Ninguna de las dos puede gastar |
| Tu nombre, tu correo o tu identificación | Nunca, si vendes |
| Tu frase de recuperación o tu clave privada | Nunca en un chat, un correo o un formulario de este sitio. Solo la consola y las apps la piden, en tu propio dispositivo, para abrir una billetera o enviar dinero |

Si alguien te pide la frase y dice que es de Critorino, miente. Nuestras cuentas están en la [página de ayuda](/support), y
nunca te escriben primero.

## Qué no ha revisado nadie todavía

- **Ninguna empresa externa ha auditado el código.** Tiene pruebas automáticas, y cualquiera puede leerlo.
- **Es nuevo.** Critorino abrió en diciembre de 2026, así que hay pocos usuarios y pocas reseñas que leer.
- **Cuando usas nuestras páginas, tienes que confiar en ellas.** Alguien que entrara a critorino.com podría mostrar otra dirección
  al cobrar. Compárala en los pedidos importantes, o [usa tu propia copia](/open-source).

## Si algo sale mal

**Critorino cierra.** Lo que te pagaron está en tu billetera y ahí se queda. Los enlaces de pago
dejarían de abrir en critorino.com, y [tu propia copia](/open-source) abre los mismos. Las tiendas y los pedidos hechos con la API
dejarían de funcionar.

**Te pagan otro monto.** El pedido dice cuánto llegó. El dinero ya es tuyo, así que tú decides.

**Envías dinero a una dirección equivocada.** Nadie puede traerlo de vuelta, y eso nos incluye.

**Pierdes tu frase de recuperación.** Nadie puede restaurarla. Escríbela en papel antes de tu primer cobro.

**Un cliente que pagó con tarjeta pide un reembolso.** [Lo envías desde tu billetera](/guides/card-payments#after-you-are-paid).

## Fuentes

Nuestras [notas de seguridad](https://github.com/critorino/critorino/blob/main/docs/SECURITY.md), los [términos](/terms) y la
[política de privacidad](/privacy), leídos el 27 de diciembre de 2026.
