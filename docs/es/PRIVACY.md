# Política de privacidad

Qué sabemos de ti, por qué, por cuánto tiempo y cómo pedir que se borre. Guardamos lo mínimo que el servicio necesita. No hay cuentas,
cookies ni publicidad. Contamos las visitas sin saber quién vino. Esta política rige desde el %UPDATED%.

## 1. Quién es responsable

%IDENTITY%

Esa persona o empresa decide cómo se usan tus datos. Hay una excepción: los datos de los clientes de una tienda son de la tienda, y los
manejamos por ella según los [términos de tratamiento de datos](/data-processing).

## 2. Qué guardamos

| Cuando | Guardamos | Para qué | Por cuánto tiempo |
|---|---|---|---|
| Abres o pagas un enlace de pago | Nada. El pedido va en la parte de la dirección que está después del `#`, que los navegadores no envían | No lo necesitamos | Nunca lo tenemos |
| Creas un enlace corto | El pedido que lleva: nombres, direcciones, montos, artículos y nota | Para abrir el enlace | Hasta su fecha límite, o 24 horas si no tiene |
| Pagas con tarjeta | Los montos, el estado, una dirección de un solo uso y la transacción. Si el proveedor de tarjetas necesita tu correo, va a él y no lo guardamos | Para seguir el pago | 7 días |
| Pagas con otra moneda | La moneda, los montos, el estado y la transacción | Para seguir la conversión | 7 días |
| Compras cripto o cambias | La moneda, los montos, el estado, la dirección de depósito de un cambio y la transacción | Para seguirlo y ayudarte si falla | 14 días |
| Abres un caso de soporte | El tema, la referencia, tus mensajes y, si lo escribes, tu correo | Para responderte | 90 días después del último mensaje |
| Nos escribes un correo | Tu dirección y lo que envías | Para responderte | Mientras lo necesitemos para tu asunto. Puedes pedirnos que lo borremos antes |
| Usas la API, una tienda o el bot | Lo que dicen las secciones 4 y 5 | Para darte el servicio | Lo que dicen las secciones 4 y 5 |
| Visitas una página de este sitio | Una más en la cuenta de esa página ese día, y del sitio del que vienes. Sin dirección IP, sin identificador y sin nada de tu dispositivo. Las páginas de pago y de productos no se cuentan | Para saber qué páginas sirven | 400 días, solo como totales |
| Visitas cualquier página | Un registro de la conexión: dirección IP, hora, página y resultado | Para cuidar el servicio y encontrar fallas | Hasta 7 días en servidores propios. Nuestro proveedor de alojamiento lleva su propio registro según su política |

Si una compra o un cambio falla, la referencia que le dio el servicio de cambio se queda hasta que soporte cierre el caso.

Cuando empiezas una compra o un cambio, le pasamos tu dirección IP, navegador, idioma, zona horaria y sistema al servicio de cambio, que los
pide para revisar cada operación. No los anotamos.

**Por qué podemos hacerlo.** Para darte lo que pediste: pagos, la API, tiendas, casos y el bot. Por nuestro interés legítimo en cuidar el
servicio: los registros de conexión y los límites de solicitudes. Con tu consentimiento para lo opcional, como el correo en un caso, que
puedes retirar cuando quieras. Y porque la ley nos obliga, cuando lo pide una autoridad con ese poder. Al darnos datos de cualquiera de
estas formas nos autorizas a usarlos para lo que dice esta política.

## 3. Qué se queda en tu dispositivo

Estas cosas las guarda tu navegador y no se nos envían:

- **La página de cobro** guarda tu nombre y tus direcciones solo si marcas "Recordar en este dispositivo", con una lista de los enlaces que
  creaste ahí y sus fechas límite, para avisarte antes de que uses otra vez una dirección. "Olvidar" borra las dos cosas.
- **La página de pago** recuerda qué hiciste con un enlace, como la moneda, el monto, el pago que empezaste y si ya se pagó, para no pedirte
  que pagues dos veces. Guarda los últimos 20 enlaces, hasta por 30 días. Si demuestras un pago en Monero, también guarda los dos códigos de
  ese pago hasta que la red lo confirme.
- **Comprar y Cambiar** recuerdan la operación que está abierta, hasta que termina.
- **Tu tienda** queda abierta hasta que cierras la pestaña. Guarda su contraseña para otro día solo si pides mantener la sesión abierta, cifrada con una clave que este navegador puede usar pero que nadie puede sacar de él. Al cerrar la sesión se borran las dos.
- **Lo que compraste** en una tienda se reconoce por un pase, y **tus casos** por un enlace privado. El navegador guarda los dos, y puedes
  copiarlos.
- **La consola y las apps** guardan las claves públicas de tus billeteras, tus cobros y, solo si lo eliges, una clave que puede gastar. Las
  billeteras y las claves están cifradas.

Si borras los datos del sitio en tu navegador, se borra todo esto.

## 4. La API de pagos y las tiendas

- **De tu clave:** una copia irreconocible de ella, el nombre que le pones, tus direcciones de aviso y las direcciones de cobro o claves
  públicas maestras que subes. Una clave pública maestra muestra todas las direcciones que puede crear y, con ellas, la historia de esa
  billetera.
- **De cada pago:** su referencia, monto, monedas, direcciones, estado, lo que se vio en la blockchain, y la descripción y los metadatos que
  agregues.
- **De cada cambio o compra que empieza tu clave:** su número, estado, monedas, montos, dirección de depósito y tu referencia. No las
  direcciones que dio tu usuario. Lo que nos dices de su conexión va al servicio de cambio y no se guarda.
- **De una tienda:** sus productos, nombre, color y logo, la moneda de tus informes, tu propia dirección web y los pagos que firmaste. De cada
  cliente: qué compró, hasta cuándo, cuántos créditos le quedan y el identificador que le diste.
- **De una venta a un visitante:** una forma irreconocible de su dirección de red que cambia cada día, para que una sola persona no pueda
  ocupar todas las direcciones de una tienda. Nadie les pide a los compradores su nombre ni su correo.
- **Por cuánto tiempo:** los pagos, cambios, compras y sus eventos se borran 30 días después de que dejamos de vigilarlos, o 365 días mientras
  tengas una licencia y durante 30 días después de que termine. Los pagos abiertos se quedan mientras se vigilan. Los productos y clientes de
  una tienda se quedan hasta que la borres, porque son lo que la gente pagó.
- **Durante 24 horas:** las respuestas a tus últimas solicitudes, para que una repetida no se haga dos veces.
- **Para borrar todo de una vez:** "Borrar la tienda" en tu tienda, o `DELETE /api/v1/merchant`.

No pongas datos personales en la referencia, que se guarda tal como la escribes para que puedas buscarla.

## 5. El bot de Telegram

- **Qué guarda:** el número de tu chat, tu idioma y configuración, las direcciones de billetera que guardas, tus cobros, los productos que
  vendes y quién los compró, las compras que quieres que te recordemos y tus casos.
- **Por cuánto tiempo:** los cobros terminados, 30 días. Los cambios y las compras se siguen hasta por 4 días. Los casos, 90 días después del
  último mensaje. Un chat que nadie ha usado en un año se borra completo, a menos que a sus clientes todavía les quede tiempo.
- **En nuestro grupo:** una forma irreconocible del número de quien entra, durante 2 días, para frenar enlaces de estafas.
- **Para borrar todo de una vez:** "Borrar mis datos" en la configuración del bot.

Telegram ve y conserva esos chats según su propia política de privacidad, y no están cifrados de extremo a extremo.

## 6. Quién más recibe datos

| Quién | Qué | Cuándo |
|---|---|---|
| Un proveedor de tarjetas con licencia | El monto, tu correo si lo necesita de nosotros, y de tu conexión el país, el idioma y el tipo de navegador. En su página te pide los datos de la tarjeta y de identidad, que nunca vemos | Pagas o compras con tarjeta |
| Un servicio de cambio | Las monedas, los montos, la dirección que las recibe y la de reembolso. También tu dirección IP, navegador, idioma, zona horaria y sistema; desde el bot, solo el idioma | Compras, cambias o pagas con otra moneda |
| Servicios públicos de blockchain | Tu dirección IP y la dirección que se consulta | Una página revisa un pago |
| Servicios públicos de precios | Tu dirección IP | Nuestros propios precios no están disponibles |
| El sitio que aloja la foto de un producto | Tu dirección IP | Quien vende agregó una foto |
| Nuestro proveedor de alojamiento, hoy Cloudflare | Todo lo que pasa por nuestros servidores | Siempre |
| Nuestro proveedor de correo, hoy Zoho | Los correos que nos envías y nuestras respuestas | Escribes a una de nuestras direcciones |
| Telegram | Los mensajes del bot y los avisos | Usas el bot o vinculas un chat |
| Jueces y autoridades | Lo que pidan, si lo tenemos | La ley nos obliga |

Los servicios públicos que consulta una página están en el código fuente, en `packages/core/src/networks.ts`. Nuestros propios servidores
consultan además a Tenderly y Nodies, que ven la dirección consultada pero no quién eres. No vendemos tus datos, no se los damos a anunciantes ni
entrenamos inteligencia artificial con ellos.

## 7. Blockchains públicas

Lo que se escribe en una blockchain es público y se queda ahí para siempre. Ni nosotros ni nadie puede cambiarlo o borrarlo. Quien sepa que una
dirección es tuya puede ver qué recibe y qué envía.

## 8. Las apps para Windows, Linux y Android

Una vez al día, mientras está abierta, una app descargada de este sitio le pregunta cuál es la versión más nueva (`/downloads.json`). El sitio
ve la dirección IP del dispositivo, y nada sobre ti, tus billeteras o tus pagos. Un interruptor en la primera pantalla lo desactiva. Una app
instalada desde una tienda no pregunta.

Si usas tu propia copia del software, lo que guarda es tuyo y no lo vemos. Usa nuestros servicios solo para tarjetas, compras y cambios.

## 9. Cómo los protegemos

- Todo viaja por HTTPS.
- Los correos, los mensajes, las claves públicas maestras, los secretos de los avisos, las descripciones, lo que entrega un producto, a quién se
  le paga y los identificadores de tus clientes se guardan cifrados. La clave la tiene el servicio. Eso protege una copia robada de la base de
  datos, no frente al propio servicio.
- Las claves de la API, los pases y los casos se guardan de forma irreconocible, para que nadie pueda leerlos desde la base de datos.
- Al panel de administración solo entra la persona responsable. Pide una contraseña y otras verificaciones, y anota quién hizo qué.
- Las copias para emergencias pueden conservar algo que borraste hasta por 30 días más.
- Si una falla de seguridad te pone en riesgo, le avisamos a la autoridad y a ti en el plazo que fije la ley, en este sitio y por todos los
  medios que tengamos para contactarte.

## 10. Otros países

Nuestros proveedores de alojamiento y de correo, Telegram, el proveedor de tarjetas y el servicio de cambio trabajan en varios países, entre ellos Estados
Unidos, y tus datos pueden manejarse allí. Donde la ley lo pide, usamos las cláusulas contractuales tipo de la Comisión Europea u otra garantía
que la ley acepte. Al usar esos servicios autorizas esto.

## 11. Tus derechos

Puedes preguntarnos qué tenemos sobre ti, recibir una copia que puedas usar en otro lugar, corregirlo, borrarlo, limitar o rechazar un uso y
retirar un consentimiento. También puedes pedir la prueba de lo que autorizaste. Es gratis.

- **Cómo.** La mayor parte la puedes hacer directamente, con los botones que nombramos arriba. Para lo demás, abre un
  [caso](/support#topic=other). Dinos la clave, el caso o el chat al que pertenecen los datos: no sabemos tu nombre, así que no hay otra forma
  de encontrarlos.
- **Cuándo.** Respondemos una consulta dentro de 10 días hábiles, y una corrección o un borrado dentro de 15. Si necesitamos más tiempo, te
  decimos por qué y te damos una fecha, nunca más de 5 días hábiles después.
- **Si no estás de acuerdo con nuestra respuesta**, puedes quejarte ante la autoridad de protección de datos de tu país. %DATA_AUTHORITY%

## 12. Decisiones automáticas

No tomamos decisiones automáticas que afecten tus derechos, y no hacemos perfiles. El proveedor de tarjetas y el servicio de cambio pueden
decidir de forma automática cuando revisan una transacción. Pídeles que la revise una persona.

## 13. Menores de edad

El servicio no es para menores de 18 años, y no guardamos sus datos a sabiendas. Si crees que tenemos alguno,
[avísanos](/support#topic=other) y lo borramos.

## 14. Cambios

Publicamos aquí cada versión nueva con su fecha. Si cambia qué guardamos o quién lo recibe, lo decimos en este sitio antes de que se aplique.
Conservamos los datos solo durante los tiempos escritos aquí.

El 30 de diciembre de 2026 agregamos los correos que las personas nos envían y el proveedor que los guarda.

Personas en California: no vendemos ni compartimos información personal, y no hay rastreo que una señal de "No rastrear" tenga que detener.
