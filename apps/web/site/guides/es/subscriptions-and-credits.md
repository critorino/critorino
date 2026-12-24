# Cobra una suscripción o vende créditos en tu app, sin servidor

Crea un producto en [tu tienda](/shop), copia su texto y pégalo en el asistente que construye tu app. Tu app lo vende y
hace una sola pregunta antes de cada uso: ¿esta persona pagó? No necesitas servidor, cuenta ni clave secreta.

## Cómo funciona

1. **Crea el producto.** Escribe su nombre y su precio, y elige cómo se paga: una vez, por mes o en créditos.
2. **Ponlo en tu app.** Pega el texto del producto en Lovable, Bolt, Replit, Cursor o Claude Code. También puedes
   compartir su página tal como está.
3. **El cliente paga**, en cripto, o con tarjeta si aceptas tarjetas. Recibe un pase, que funciona como una entrada.
4. **Tu app pregunta por el pase.** La respuesta dice si está pagado, hasta cuándo y cuántos créditos quedan.

El dinero va directo a tu propia billetera.

## Cuál elegir

| Vendes | Elige | Qué hace tu app |
|---|---|---|
| Un libro digital, una plantilla, una entrada | Un solo pago | Muestra el enlace o el código después de pagar |
| Acceso por mes | Suscripción | Se abre mientras no pase la fecha |
| Imágenes, mensajes, búsquedas | Créditos | Gasta uno antes de cada uso |

## Por qué no lleva ninguna clave secreta

Investigadores de seguridad revisaron unos 130,000 sitios hechos con creadores de apps con IA, y 1 de cada 5 dejaba a la
vista un secreto, como una contraseña o una clave. Quien encuentra uno puede usarlo igual que su dueño.

El id de un producto está hecho para ser público. Solo puede vender ese producto, a ese precio y a tus propias
direcciones. Quien lo copie puede hacer una sola cosa: comprarte.

## En una página web normal

Estas dos líneas cierran una parte de cualquier página hasta que el visitante paga:

```html
<div data-locked hidden>Only people who paid see this.</div>
<script src="%SITE_URL%/unlock.js" data-product="prd_..." defer></script>
```

Pon el id de tu producto en lugar de `prd_...`. Donde empieza la parte cerrada aparece un botón con el precio.

## Pruébalo antes de cobrarle a alguien

Abre una tienda de práctica. Funciona como una real, en redes de prueba. Empieza una compra en tu app y luego presiona
"Simular el pago" en tu tienda: tu app se abre como lo haría para un cliente.

## Lo que no puede hacer

- **Nunca cobra solo.** Nadie puede sacar cripto de una billetera sin su dueño. Los clientes vuelven a pagar para renovar,
  y te enteras tres días antes de que se acabe su tiempo.
- **No puede esconder lo que el navegador ya tiene.** Alguien curioso lo puede encontrar. Guarda lo que vale la pena
  pagar en un servidor, o en el texto del producto, que llega solo después de pagar.
- **No puede enviar reembolsos por ti.** Un reembolso es un pago que haces tú. Después cierra el acceso de ese cliente en
  tu tienda.
- **No puede saltarse las revisiones del proveedor de tarjetas.** A quien paga con tarjeta le pueden pedir identificación.
  A ti nunca. [Lo que van a ver](/guides/card-payments).

## Cuánto cuesta

Los productos, sus páginas y los pagos en cripto son gratis. Tus primeros 10 clientes con suscripción o créditos también.
Para tener más, una licencia los cubre a todos: pagas una vez por unos meses y nada se renueva. Las tarjetas llevan una
[comisión de servicio](/guides/fees-and-limits).

## Fuentes

Leídas el 22 de diciembre de 2026.

- [RedHunt Labs](https://redhuntlabs.com/blog/echoes-of-ai-exposure-thousands-of-secrets-leaking-through-vibe-coded-sites-wave-15-project-resonance/): secretos a la vista en sitios hechos con creadores de apps con IA.
