# Agrega pagos en cripto a tu tienda

Desde un enlace que pegas en un chat hasta el pago dentro de tu propio código. Elige el nivel que te
sirva; puedes subir después sin cambiar nada de lo que ya enviaste. Nada de esto requiere cuenta, y
el dinero siempre va directo a tu billetera.

## Elige tu nivel

| Nivel | Esfuerzo | Qué obtienes |
|---|---|---|
| 1. Un enlace | Sin código, 2 minutos | Una página de pago para un cobro, enviada por chat, correo o código QR |
| 2. Un botón o el pago insertado | Pega HTML, 5-10 minutos | Un botón de pago en tu sitio, o el pago dentro de tu página |
| 3. Pagar y volver a tu sitio | Un campo más | El cliente vuelve a tu página de agradecimiento después de pagar |
| 4. Tu plataforma de tienda | 15-30 minutos | Shopify y otras con su propio método de pago manual<!--api-->, y un plugin para WooCommerce<!--/api--><!--noapi-->, también WooCommerce<!--/noapi--> |
| 5. Tu propio código | Pocas líneas, sin clave | Enlaces creados por pedido en tu servidor, pago confirmado en la blockchain |
| 6. API y webhooks | Una clave, sin cuenta | Pagos en cripto y con tarjeta con aviso a tu servidor, compras con tarjeta y cambios |
| 7. Tu asistente o agente de IA | Una frase | Cualquiera de los anteriores, escrito para ti |

Todos los niveles crean el mismo enlace. La lista completa de campos está en la
[página para programadores](/developers) (en inglés).

## 1. Un enlace

```
https://<checkout host>/pay#to=base:0xYourAddress&amount=25.00&name=Your%20Shop&title=Logo%20design
```

O llena la [página de cobro](/request), que también crea un código QR y una factura en PDF. Agrega
`expires=2030-01-31T18:00:00Z` (o la hora Unix en milisegundos) si el precio no debe quedar abierto para
siempre, y `ref=INV-1042` para emparejarlo con tus registros.

## 2. Un botón o el pago insertado

Después de crear un enlace en la página de cobro, su menú Compartir copia un **botón de pago** (un
enlace normal con estilos) o un **código para insertar** (el pago en un marco dentro de tu página).
Los dos, listos para editar, están en la [página para programadores](/developers#ways-to-add-it-to-your-site).
Ninguno carga scripts, guarda cookies ni rastrea a los visitantes.

Un enlace por producto funciona bien con precios fijos: un botón de donación, un libro digital, una
cita de asesoría.
<!--api-->
Para mantener cerrada una parte de una página hasta que alguien pague, crea un producto en [tu tienda](/shop) y pega dos
líneas:

```html
<div data-locked hidden>Only people who paid see this.</div>
<script src="https://<checkout host>/unlock.js" data-product="prd_..." defer></script>
```

`<div data-delivers></div>` muestra el texto propio del producto, que no está en la página antes de pagar. En tu propio
script, `Critorino.spend(1)` gasta un crédito y el evento `critorino` te avisa cuando algo cambia. El código
fuente trae una página completa, `examples/locked-page.html`, y una app con servidor, `examples/credits-app.ts`.
<!--/api-->
## 3. Pagar y volver a tu sitio

Agrega `return` con la página a la que debe llegar el cliente después. Pon ahí tu número de pedido, para
que tu página sepa de cuál se trata:

```
https://<checkout host>/pay#to=base:0xYourAddress&amount=49.00&name=Your%20Shop&ref=ORDER-1042&return=https%3A%2F%2Fyourshop.example%2Fthanks%3Forder%3DORDER-1042
```

Cuando el pago se confirma, la página muestra "Pago recibido" con un botón para volver a tu página. Si
tu página está en el mismo sitio que la de pago, vuelve sola después de unos segundos. En un pago
insertado, el botón abre tu página en la ventana completa.

**Una visita a tu página de agradecimiento no prueba el pago.** Cualquiera puede abrir esa URL. Antes
de entregar, confirma que tu dirección recibió el monto (mira "Knowing that you were paid" en la
página para programadores) o revisa el cobro en la vista Actividad de la consola.

## 4. Plataformas de tienda

El patrón es el mismo en todas: agrega el **método de pago manual** de la tienda con el nombre
"Cripto" y muéstrale al cliente un enlace de Critorino hecho con el total y el número del pedido. Tú
marcas el pedido como pagado cuando el pago está en la blockchain. No hace falta plugin ni aprobación
de una app.

### Shopify

1. **Configuración, Pagos, Métodos de pago manuales, Crear método de pago personalizado.** Llámalo
   `Crypto (Critorino)`. En "Detalles adicionales" escribe: "Recibirás un enlace de pago en la página
   siguiente y por correo. Paga dentro de 24 horas."
2. **Configuración, Notificaciones, Notificaciones para clientes, Confirmación de pedido, Editar código.** Agrega esto donde deba
   aparecer el enlace:

```liquid
{% for transaction in transactions %}
  {% assign method = transaction.gateway_display_name | downcase %}
  {% if method contains "critorino" %}
    {% assign total = total_price | divided_by: 100.0 | round: 2 %}
    {% assign ref = order_name | remove: "#" | prepend: "SHOP-" %}
    {% assign deadline = created_at | date: "%s" | plus: 86400 | times: 1000 %}
    <p><a href="https://<checkout host>/pay#to=base:0xYourAddress&amount={{ total }}&name={{ shop.name | url_encode }}&ref={{ ref }}&expires={{ deadline }}&return={{ order_status_url | url_encode }}">Paga {{ total_price | money }} con cripto</a></p>
  {% endif %}
{% endfor %}
```

3. Haz un pedido de prueba con ese método y revisa el enlace. El nombre exacto del método puede cambiar
   según el idioma de Shopify, por eso el código busca "critorino" en minúsculas; imprime
   `{{ transaction.gateway_display_name }}` una vez si el enlace no aparece.
4. Cuando llegue el pago (en tu billetera o en la consola, con la referencia `SHOP-1001`), abre el
   pedido y elige **Marcar como pagado**.

El enlace lleva un monto en dólares, así que úsalo en una tienda que venda solo en dólares: `total_price` viene en la
moneda que eligió cada cliente. Si tu tienda vende en otra moneda, pon tú el monto convertido a
dólares o fija el precio en una criptomoneda con `currency=USDC`, y muestra tu moneda con `local=`
(por ejemplo `local=45.00 EUR`), que la página de pago enseña junto al precio en dólares.

### WooCommerce

<!--api-->**Con el plugin.** Los pedidos pasan solos a "procesando" cuando el pago se confirma.

1. Descarga `critorino-woocommerce-<version>.zip` de las versiones publicadas en el repositorio público, y agrégalo en **Plugins,
   Añadir plugin, Subir**.
2. En **WooCommerce, Ajustes, Pagos, Critorino**, actívalo y pega la clave pública extendida de tu billetera o tus
   direcciones para recibir. Nunca pide una frase de recuperación.
3. Si tus precios no están en dólares, escribe cuánto vale un dólar en tu moneda. Guarda. La clave se crea sola.
4. Compra algo barato en tu propia tienda para probarlo.

El cliente elige la moneda en la página de pago. Un pago incompleto o tarde deja el pedido en espera con una nota, y
tú decides. El plugin le envía al servicio el número y el total del pedido, nunca quién es tu cliente.

**Sin el plugin**, y sin el servicio:

<!--/api-->1. **WooCommerce, Ajustes, Pagos, Pagos por cheque.** Actívalo, cambia el título a `Cripto` y pon como
   descripción "Recibirás un enlace de pago en la página siguiente."
2. Agrega esto al `functions.php` de tu tema o a un plugin de fragmentos de código. Muestra un botón de
   pago en la página de pedido recibido para ese método:

```php
add_action('woocommerce_thankyou_cheque', function ($order_id) {
    $order = wc_get_order($order_id);
    $link = 'https://<checkout host>/pay#' . http_build_query([
        'to' => 'base:0xYourAddress',
        'amount' => number_format((float) $order->get_total(), 2, '.', ''),
        'name' => get_bloginfo('name'),
        'ref' => 'WC-' . $order->get_order_number(),
        'expires' => (string) ((time() + 86400) * 1000),
        'return' => $order->get_checkout_order_received_url(),
    ], '', '&', PHP_QUERY_RFC3986);
    echo '<p><a class="button" href="' . esc_url($link) . '">Pagar con cripto</a></p>';
});
```

3. Cuando llegue el pago, pasa el pedido a Procesando.

### Todo lo demás

Wix, Squarespace, Webflow, Carrd, páginas tipo Gumroad, Notion, páginas de enlaces para redes y
boletines aceptan un enlace o un botón. Usa un enlace con precio fijo por producto, o el nivel 5
cuando el precio cambia en cada pedido.

## 5. Tu propio código

Crea el enlace en tu servidor cuando el cliente va a pagar, guarda la referencia con el pedido y
confirma en la blockchain antes de entregar. Sin clave ni SDK:

```ts
const link = new URL("https://<checkout host>/pay");
link.hash = new URLSearchParams({
  to: "base:0xYourAddress",
  amount: order.total.toFixed(2),
  name: "Your Shop",
  ref: `ORDER-${order.id}`,
  expires: String(Date.now() + 60 * 60 * 1000),
  return: `https://yourshop.example/orders/${order.id}`,
}).toString();
redirect(link.toString());
```

```python
import time
from urllib.parse import urlencode
link = "https://<checkout host>/pay#" + urlencode({
    "to": "base:0xYourAddress",
    "amount": f"{order.total:.2f}",
    "name": "Your Shop",
    "ref": f"ORDER-{order.id}",
    "expires": str(int((time.time() + 3600) * 1000)),
    "return": f"https://yourshop.example/orders/{order.id}",
})
```

Para confirmar, lee el saldo o las transferencias de tu dirección desde cualquier servicio público (hay
ejemplos por red en la página para programadores). Dale a cada pedido abierto su propia dirección, o
cobra en USDC en Solana, donde cada enlace lleva su propia referencia, para que dos pagos nunca se
confundan.

## 6. API y webhooks

Para apps que prefieren un aviso en vez de revisar la blockchain: creas un pago con una llamada,
Critorino vigila las direcciones y envía un webhook firmado cuando se paga. La misma clave acepta
tarjetas y permite que tus usuarios compren cripto con tarjeta o cambien monedas. La clave no necesita
cuenta, solo un breve cálculo de prueba de trabajo. Mira la [API de pagos](./HOSTED.md) (en inglés).

¿Empiezas de cero? La [tienda en Next.js](https://github.com/critorino/critorino/tree/main/examples/nextjs-store) tiene productos,
páginas de pedido y un webhook que revisa la firma, y no necesita base de datos.

También vende productos, suscripciones y paquetes de créditos. Una app sin servidor puede usarla sin llevar ninguna
clave: el id del producto es público y solo puede vender ese producto a su precio. El servicio recuerda quién pagó, hasta
cuándo y cuántos créditos le quedan.<!--api--> [Tu tienda](/shop) hace todo eso con botones y te da el texto para pegar en
un asistente de IA.<!--/api-->

## 7. Tu asistente o agente de IA

Dile a tu asistente de programación:

> Lee https://<checkout host>/llms-full.txt. Agrega una opción "Pagar con cripto" que lleve al cliente a
> un enlace de pago de Critorino por el total del pedido, con mi dirección de Base 0xYourAddress, el
> número de pedido como ref y mi página de agradecimiento como return. Confirma el pago en la
> blockchain antes de marcar el pedido como pagado.

Un agente que vende algo puede crear un enlace igual y enviárselo al comprador. Un agente que paga y
tiene otra moneda puede usar la API de conversión descrita en la página para programadores.

## Ejemplos

| Quién | Qué usa | Cómo |
|---|---|---|
| Una persona independiente | Nivel 1 | Un enlace con `title`, fecha límite a una semana y una factura en PDF desde la página de cobro |
| Alguien que vende descargas | Niveles 2 y 3 | Un botón por producto con `return` a la página de descarga, que se libera cuando se ve el pago |
| Una tienda en Shopify | Nivel 4 | El método manual y el enlace en el correo de confirmación de arriba |
| Una app que vende créditos o un plan mensual | Nivel 6 | Un producto, un pase para cada cliente y una pregunta antes de cada uso: ¿está pagado? |
| Una organización sin ánimo de lucro | Nivel 2 | Un botón de donación con unos pocos montos fijos, un enlace cada uno |
| Un agente que vende acceso a una API | Nivel 7 | El agente crea el enlace para cada comprador y revisa la blockchain por su cuenta |

## Si modificas el software

La página de pago, la de cobro y la consola son de código abierto y funcionan en tu propio servidor.
Los pagos con tarjeta y las conversiones de otras monedas pasan por los servicios de Critorino de
forma predeterminada; así funcionan sin configurar nada. Una copia que los desactive
(`CRITORINO_CARD_API=off`, `CRITORINO_SWAP_API=off`, `CRITORINO_RAMP_API=off`) o los apunte a otro
lado necesita sus propias cuentas y claves de proveedor. Los pagos en cripto no necesitan nada de eso.
