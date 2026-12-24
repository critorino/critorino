# Instala Critorino tú

El mismo software que está detrás de este sitio, gratis y de código abierto con licencia MIT. Ponlo en
tu servidor, en un alojamiento estático gratuito o en tu computador, y guarda cada clave en tu propio
dispositivo.

## Qué incluye

| Función | Qué hace |
|---|---|
| Vigilar tus billeteras | Lee cada dirección de tus billeteras solo con claves públicas, en Bitcoin, Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain, TRON y Solana. Los pagos en Monero de tus enlaces se leen con una clave de vista, que no puede gastar |
| Pedir pagos | Enlaces de pago, códigos QR, facturas en PDF y texto para correos, con artículos, imágenes, notas y fechas límite |
| Seguir cada cobro | Cuáles están abiertos, pagados, incompletos, de más o tarde, emparejados solos con tus direcciones |
| Enviar y reunir | Mueve fondos o junta muchas direcciones en una. Escribes tu frase de recuperación solo al enviar; se usa en tu navegador y nunca se guarda. Si lo prefieres, guarda una clave en tu propio dispositivo y aprueba con una contraseña o tu huella, hasta un límite diario |
| Pagar a varias personas | Pega una lista desde una hoja de cálculo, revisa cada línea y apruébala una vez. Guárdala y recibe un aviso cuando toque pagarla, cada semana o cada mes. Nadie cobra dos veces si la página se cierra a la mitad |
| Cambiar | Cambia entre miles de monedas en `/swap`, u otras monedas a USDT desde la consola, siempre a tu propia dirección |
| Comprar cripto con tarjeta | Compra BTC, ETH, SOL, USDT y otras monedas en tus redes con tarjeta débito o crédito, entregadas en tu propia dirección |
| Aceptar tarjetas | Deja que tus clientes paguen tus enlaces con tarjeta; tú recibes USDC |
| Tu página de pago, tu dominio | La página de pago y la de cobro en tu propio sitio, o insertadas en tus páginas |
| Lista para agentes | `AGENTS.md` y `CLAUDE.md` en el repositorio explican a los asistentes de programación cómo está hecho el código y qué no debe cambiar nunca, para que puedas pedirles que lo adapten |

La app de Android hace lo mismo, salvo alojar un checkout, y firma en el teléfono. Descárgala de este sitio; más adelante habrá una copia en F-Droid.

## Lo que nunca hace

- Nunca tiene tu frase de recuperación ni tus claves privadas. El servidor no guarda ninguna clave; la
  consola guarda solo claves que vigilan, cifradas con tu contraseña en tu dispositivo.
- Nunca se pone entre tu cliente y tu billetera. Los pagos van directo a tus direcciones.
- Nunca nos dice nada sobre ti ni sobre tus billeteras. Solo contacta los servicios públicos de blockchain, un servicio de
  precios y los servicios de tarjeta y conversión de Critorino cuando usas esas funciones. Las apps descargadas de
  este sitio también le preguntan una vez al día cuál es la versión más nueva, y puedes desactivarlo.

## Comisiones

Los pagos en cripto son gratis: Critorino no cobra comisión, nunca. Los pagos con tarjeta a quien vende
llevan una comisión de servicio, 6% hoy y siempre entre el 5% y el 10%, más el 2-5% del proveedor de
tarjetas. Comprar cripto con tarjeta lleva un 4% y cambiar monedas un 1%, ya descontados del monto que
ves, igual que las comisiones del proveedor de tarjetas, del cambio y de la red. Que un cliente pague con
otra moneda no te cuesta nada: su precio incluye el costo del cambio, y de 0.5% a 1% del pago para
Critorino. Las comisiones se pueden leer antes de pagar.

### Por qué tres funciones usan nuestros servicios

Los pagos en cripto nunca pasan por nosotros: tu servidor o tu navegador lee la blockchain
directamente. Las tarjetas, las compras con tarjeta y los cambios son distintos. Necesitan cuentas con
proveedores, y nosotros ya las tenemos, así que tu copia llama a `card.critorino.com`,
`ramp.critorino.com` y `swap.critorino.com` y funciona desde el primer minuto sin registrarte en nada.
Así también se sostiene el proyecto. Los servicios nunca reciben tus claves ni tu frase de
recuperación, y pagan solo a la dirección que das.

Desactívalos con `CRITORINO_CARD_API=off`, `CRITORINO_RAMP_API=off` y `CRITORINO_SWAP_API=off`, o
apúntalos a servicios propios; una copia que los reemplace necesita sus propias cuentas y claves de
proveedor.

## Dónde funciona

| Lugar | Costo | Notas |
|---|---|---|
| Un VPS pequeño | Desde unos pocos dólares al mes | Consola, página de pago y de cobro; un solo programa en Rust detrás de cualquier proxy HTTPS |
| Cloudflare Pages | Plan gratuito | Página de pago y de cobro, más enlaces cortos |
| Cualquier alojamiento estático | Gratis en la mayoría | Página de pago y de cobro con enlaces completos |
| Tu propio computador | Gratis | La consola funciona ahí; tus enlaces se abren en critorino.com o por un túnel temporal (`docs/LINK-ADDRESS.md`) |

La guía de instalación del repositorio (`docs/DEPLOYMENT.md`, en inglés) explica cada opción, con
configuraciones para copiar y pegar.

## En tu propio computador

Hay un programa listo para Windows y Linux: un solo archivo con todo adentro. En Windows es una app con su propia
ventana; en Linux abre la consola en tu navegador. Nadie más en tu red puede acceder a él.
Descárgalo de las versiones publicadas en el repositorio, o compílalo con `npm run release`
(`docs/RELEASES.md`).

## En un servidor

- **Qué necesita.** El programa usa unos 10 MB de memoria y ninguna base de datos, así que basta el VPS más pequeño. Tú
  agregas un dominio y un proxy HTTPS como Caddy o nginx.
- **Cómo instalarlo.** Toma el archivo de Linux de las versiones publicadas e inícialo con `--no-browser`. No hay que
  compilar nada.
- **Cómo actualizarlo.** Reemplaza el archivo y reinícialo. Los enlaces que ya enviaste siguen funcionando, porque el pedido
  va dentro de ellos.
- **Qué respaldar.** Tus claves y pedidos están en tu navegador, no en el servidor: exporta una copia en los ajustes de la
  consola. Si usas enlaces cortos, define `CRITORINO_DATA` y copia también esa carpeta.
- **Qué mantener privado.** La consola no tiene inicio de sesión. Publica solo la página de pago, y entra a la consola por
  SSH, una VPN o un control de acceso.

## Empieza en cinco minutos

Para usarlo desde el código:

```bash
git clone <repository> critorino && cd critorino
npm ci && npm run build:web
cargo build --release -p critorino-server
./target/release/critorino-server
```

Abre `http://localhost:3001`, conecta las claves públicas de tu billetera (o pega una frase para
obtenerlas; se borra enseguida) y crea tu primer enlace de pago.
