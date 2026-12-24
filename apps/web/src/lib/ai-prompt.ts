export interface Sold {
  id: string;
  kind: "once" | "subscription" | "credits";
  name: string;
  price: string;
  months: number | null;
  credits: number | null;
}

export interface Places {
  api: string;
  site: string;
  /** Practice products use pretend money. */
  test: boolean;
}

const ENGLISH = (sold: Sold, { api, site, test }: Places): string => {
  const what = sold.kind === "subscription" ? `a subscription: each payment of $${sold.price} lasts ${sold.months === 1 ? "one month" : `${sold.months} months`}` : sold.kind === "credits" ? `a pack of ${sold.credits} credits for $${sold.price}` : `one payment of $${sold.price}`;
  const steps = [
    `Buy button: POST ${api}/api/v1/products/${sold.id}/buy with the JSON body {"returnUrl": "<the address of this page>"}. The answer has "pass" and "payment.checkoutUrl". Save the pass in localStorage, then send the browser to checkoutUrl.`,
    `On every visit with a saved pass: GET ${api}/api/v1/pass with the header "Authorization: Bearer <pass>". Open the paid part only while "paid" is true. While "status" is "waiting", ask again every 10 seconds and offer "payment.checkoutUrl" to finish paying.`,
    sold.kind === "subscription" ? `Show "until" as the end date. When "paid" becomes false, show the buy button again and send the old pass in the body as "pass", so the new time goes to the same customer.`
      : sold.kind === "credits" ? `Before each use: POST ${api}/api/v1/pass/spend with the pass in the Authorization header, a header "Idempotency-Key" with a unique id for that use, and the body {"credits": 1}. Do the work only after an answer of 200. An answer of 402 means there are not enough credits: show the buy button and send the old pass in the body as "pass".`
        : `If the pass has text in "delivers", show it: it is what the customer bought.`,
    `Show customers their pass with a copy button, and a box to paste one, so they can come back from another device.`,
    `Whatever the browser already has can be found by a curious person. Load paid content from my server after checking the pass there with the same request, or keep it in "delivers".`,
  ];
  return [
    `Add a paid product to my app with Critorino: "${sold.name}", ${what}.`,
    "The product id below is public. It can only sell this product, at this price, to my own addresses, so no secret key goes in the app.",
    "",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    ...(test ? ["This is a practice product: no real money can arrive. To test it, I press \"Pretend it is paid\" in my shop.", ""] : []),
    "Never ask me for a private key or a recovery phrase. When it is done, tell me in plain words how to try it.",
    `If you need more detail, read ${site}/docs/hosted-api.md`,
  ].join("\n");
};

const SPANISH = (sold: Sold, { api, site, test }: Places): string => {
  const what = sold.kind === "subscription" ? `una suscripción: cada pago de $${sold.price} dura ${sold.months === 1 ? "un mes" : `${sold.months} meses`}` : sold.kind === "credits" ? `un paquete de ${sold.credits} créditos por $${sold.price}` : `un solo pago de $${sold.price}`;
  const steps = [
    `Botón de compra: POST ${api}/api/v1/products/${sold.id}/buy con el cuerpo JSON {"returnUrl": "<la dirección de esta página>"}. La respuesta trae "pass" y "payment.checkoutUrl". Guarda el pase en localStorage y lleva el navegador a checkoutUrl.`,
    `En cada visita con un pase guardado: GET ${api}/api/v1/pass con el encabezado "Authorization: Bearer <pase>". Abre la parte paga solo mientras "paid" sea true. Mientras "status" sea "waiting", pregunta de nuevo cada 10 segundos y ofrece "payment.checkoutUrl" para terminar de pagar.`,
    sold.kind === "subscription" ? `Muestra "until" como fecha de fin. Cuando "paid" pase a false, muestra otra vez el botón de compra y envía el pase anterior en el cuerpo como "pass", para que el tiempo nuevo sea del mismo cliente.`
      : sold.kind === "credits" ? `Antes de cada uso: POST ${api}/api/v1/pass/spend con el pase en el encabezado Authorization, un encabezado "Idempotency-Key" con un id único de ese uso y el cuerpo {"credits": 1}. Haz el trabajo solo si la respuesta es 200. Una respuesta 402 significa que no alcanzan los créditos: muestra el botón de compra y envía el pase anterior en el cuerpo como "pass".`
        : `Si el pase trae texto en "delivers", muéstralo: es lo que compró el cliente.`,
    `Muestra a cada cliente su pase con un botón para copiarlo, y un campo para pegarlo, para que pueda volver desde otro dispositivo.`,
    `Lo que ya está en el navegador lo puede encontrar alguien curioso. Carga el contenido pago desde mi servidor después de revisar allí el pase con la misma consulta, o déjalo en "delivers".`,
  ];
  return [
    `Agrega un producto pago a mi app con Critorino: "${sold.name}", ${what}.`,
    "El id del producto es público. Solo puede vender este producto, a este precio y a mis propias direcciones, así que la app no lleva ninguna clave secreta.",
    "",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    ...(test ? ["Es un producto de práctica: no puede llegar dinero real. Para probarlo, presiono \"Simular el pago\" en mi tienda.", ""] : []),
    "Nunca me pidas una clave privada ni una frase de recuperación. Cuando termines, dime en palabras sencillas cómo probarlo.",
    `Si necesitas más detalle, lee ${site}/docs/hosted-api.md`,
  ].join("\n");
};

/** What to paste into Lovable, Cursor, Claude or any other assistant so it sells a product in somebody's app. */
export const productPrompt = (sold: Sold, places: Places, spanish: boolean): string => (spanish ? SPANISH : ENGLISH)(sold, places);
