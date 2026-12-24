// A small app that sells credits: each picture costs one. No framework and nothing to install.
//
//   CRITORINO_KEY=crt_test_... PRODUCT=prd_... WEBHOOK_SECRET=whsec_... node examples/credits-app.ts
//
// Get the key and the product at https://critorino.com/shop. Start with a practice shop: "Pretend it is paid" plays the customer.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const API = `${process.env["CRITORINO_API"] ?? "https://api.critorino.com"}/api/v1`;
const { CRITORINO_KEY: key, PRODUCT: product, WEBHOOK_SECRET: secret = "" } = process.env;
const port = Number(process.env["PORT"] ?? 8080);
if (!key || !product) throw new Error("Set CRITORINO_KEY and PRODUCT.");

/** The key stays on this server. The browser never sees it. */
async function critorino(path: string, options: { body?: unknown; once?: string } = {}): Promise<{ status: number; body: any }> {
  const response = await fetch(`${API}/${path}`, {
    method: options.body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", ...(options.once ? { "idempotency-key": options.once } : {}) },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  return { status: response.status, body: await response.json() };
}

/** Your own accounts go here. This example gives each browser a random user. */
function userOf(request: IncomingMessage, response: ServerResponse): string {
  const known = /(?:^|; )user=([\w-]{36})/.exec(request.headers.cookie ?? "")?.[1];
  const user = known ?? randomUUID();
  if (!known) response.setHeader("set-cookie", `user=${user}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`);
  return user;
}

async function textOf(request: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

/** A notice counts only if Critorino signed it, in the last five minutes. */
function genuine(header: string, body: string): boolean {
  const [, time = "", proof = ""] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header) ?? [];
  if (!secret || !proof || Math.abs(Date.now() / 1000 - Number(time)) > 300) return false;
  return timingSafeEqual(Buffer.from(proof, "hex"), createHmac("sha256", secret).update(`${time}.${body}`).digest());
}

const page = (credits: number, said = ""): string => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pictures</title>
<style>body{max-width:32rem;margin:3rem auto;padding:0 1rem;font:18px/1.6 system-ui}button{font:inherit;padding:.6rem 1.2rem}</style>
<h1>Pictures</h1><p>You have <strong>${credits}</strong> credits.</p><p>${said}</p>
<form method="post" action="/picture"><button>Make a picture (1 credit)</button></form><p><a href="/buy">Buy more credits</a></p></html>`;

const server = createServer(async (request, response) => {
  const html = (status: number, text: string): void => void response.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(text);
  try {
    if (request.method === "POST" && request.url === "/critorino") {
      const body = await textOf(request);
      if (!genuine(String(request.headers["critorino-signature"] ?? ""), body)) return void response.writeHead(400).end();
      const event = JSON.parse(body);
      // Credits are kept by Critorino, so there is nothing to add here. This is the place to write to a customer.
      console.log(event.type, event.data.access?.customer ?? event.data.payment?.reference ?? "");
      return void response.writeHead(200).end();
    }
    const user = userOf(request, response);
    const has = async (): Promise<{ id: string; credits: number } | undefined> => (await critorino(`paid?customer=${user}&product=${product}`)).body.access[0];
    if (request.url === "/buy") {
      const sale = await critorino(`products/${product}/buy`, { body: { customer: user, returnUrl: `http://${request.headers.host}/` } });
      if (sale.status !== 201) return html(503, page((await has())?.credits ?? 0, "The payment could not start. Nothing was charged. Try again in a few minutes."));
      return void response.writeHead(303, { location: sale.body.payment.checkoutUrl }).end();
    }
    if (request.method === "POST" && request.url === "/picture") {
      const access = await has();
      const spent = access ? await critorino(`access/${access.id}/spend`, { body: { credits: 1 }, once: randomUUID() }) : null;
      if (spent?.status !== 200) return html(402, page(access?.credits ?? 0, "You need more credits for that."));
      return html(200, page(spent.body.credits, "Here is your picture."));
    }
    html(200, page((await has())?.credits ?? 0));
  } catch (error) {
    console.error(error);
    html(500, "Something failed. Try again.");
  }
});
server.listen(port, () => console.log(`http://localhost:${port}`));
