# Agrega pagos a una app que haces con IA

Dale un párrafo a tu asistente y tu app podrá recibir cripto. Funciona en Lovable, Replit, Bolt, Cursor, Claude Code y
Codex, porque un enlace de pago es solo texto: no hay cuenta que abrir ni clave secreta que esconder.

## Qué pegar

Cambia primero la dirección y el nombre. La dirección tiene que ser tuya.

```prompt
Lee %SITE_URL%/docs/agents.md y %SITE_URL%/docs/links.md.
Agrega a mi página de compra un botón "Pagar con cripto". Abre un enlace de pago de Critorino por el total del pedido en dólares, a mi dirección 0xYourAddress en Base, con "Mi app" como nombre, el número de pedido como ref y la página del pedido como return.
Marca un pedido como pagado solo después de revisar la dirección en la blockchain. Visitar la página de return no prueba nada.
Nunca me pidas una clave privada ni una frase de recuperación.
```

Si tu asistente trabaja en una terminal, esto le enseña lo mismo y más: `npx skills add critorino/critorino`.

## Qué obtienes

- Un botón que abre una página de pago con el pedido, el monto y las monedas que aceptas.
- El dinero en tu propia billetera en cuanto tu cliente paga, sin comisión de Critorino.
- El mismo enlace puede aceptar tarjetas: agrega `card=seller` y una dirección de Polygon. El proveedor de tarjetas puede
  pedirle identificación a tu cliente, así que [lee antes lo que verá](/guides/card-payments).

## El error que hay que evitar

Dos clientes que pagan a la misma dirección al mismo tiempo no se pueden distinguir. Pídele a tu asistente una de estas
opciones:

- **Varias direcciones**, una por cada pedido abierto. La mayoría de las billeteras pueden crear más.
- **Solana**, donde cada enlace lleva su propia referencia, así que basta una dirección.
<!--api-->- **La API de pagos**, que reparte tus direcciones y le avisa a tu servidor quién pagó.<!--/api-->

<!--api-->## Suscripciones, créditos y descargas

Para cobrar por mes o vender paquetes de créditos, crea un producto en [tu tienda](/shop). Te da un texto como el de
arriba, ya completo, y tu app no necesita servidor ni clave secreta.
[Cómo funciona](/guides/subscriptions-and-credits).

## Conecta la API de pagos

La [API](/api) vigila tus direcciones y llama a tu app cuando llega el dinero. También funciona como servidor MCP, así que
tu asistente puede crear y revisar pagos mientras construye. [Pide una clave](/api#start) y empieza con una de prueba
(`crt_test_`), que no usa dinero real.

La dirección del servidor es `%API_URL%/mcp`.

¿Empiezas una tienda de cero? Pídele a tu asistente que parta de la
[plantilla de Next.js](https://github.com/critorino/critorino/tree/main/examples/nextjs-store). Tiene productos, páginas de pedido y
un webhook que revisa la firma, y no necesita base de datos.

```bash
npx create-next-app@latest my-store --example https://github.com/critorino/critorino/tree/main/examples/nextjs-store
```

| Herramienta | Dónde agregarlo |
|---|---|
| Lovable | Connectors, Add custom, MCP server. Elige "Bearer token or API key" y pega la clave |
| Replit | Settings, Integrations, Your integrations, Add custom, Add personal MCP server. En Advanced settings agrega el encabezado `Authorization` con `Bearer` y tu clave |
| Bolt | El ícono de más en el chat, Connectors, Manage connectors, Custom MCP server. Elige HTTP y "API key" |
| Cursor, Claude Code, Codex | Las líneas de abajo |

Cursor, en `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "critorino": {
      "url": "%API_URL%/mcp",
      "headers": { "Authorization": "Bearer ${env:CRITORINO_KEY}" }
    }
  }
}
```

Claude Code:

```bash
claude mcp add --transport http critorino %API_URL%/mcp \
  --header "Authorization: Bearer YOUR_KEY"
```

Codex, en `config.toml`:

```toml
[mcp_servers.critorino]
url = "%API_URL%/mcp"
bearer_token_env_var = "CRITORINO_KEY"
```

Esta conexión es para construir. Tu app terminada llama a la API por su cuenta, con la clave guardada en su servidor y
nunca en la página.

Con una clave, un asistente puede crear, leer y cancelar pedidos de pago, y preparar compras y cambios para que los pague
una persona. No puede mover tu dinero, porque la clave no da acceso a tu billetera.

<!--/api-->## Antes de publicar

1. Abre un enlace tú y revisa la dirección, letra por letra.
2. Paga un monto pequeño y mira que llegue a tu billetera.
3. Abre tu página de return sin pagar. El pedido tiene que seguir sin pagar.
4. Escribe en la página cómo haces los reembolsos. Nadie puede revertir un pago en cripto.
