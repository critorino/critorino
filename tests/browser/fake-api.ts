import type { Page, Route } from "@playwright/test";

type Json = Record<string, any>;

export const PASS = `pass_${"a".repeat(20)}_${"b".repeat(32)}`;
export const SHOP_KEY = `crt_test_${"0123456789abcdef".repeat(3)}`;
const LOOK = { name: "Ana Ceramics", color: "#c4542c", logo: null };

/** The hosted payments API as the pages see it, kept in memory. It answers in the shapes of docs/api/hosted-openapi.json. */
export class FakeApi {
  account: Json = { label: "Ana Ceramics", brand: null, reportCurrency: null, domain: null };
  pools: Json = {};
  products: Json[] = [];
  payments: Json[] = [];
  access: Json[] = [];
  webhooks: Json[] = [];
  license: Json = { active: false, until: null, customers: { serving: 0, free: 10 }, includes: { payouts: true, ownAddress: true }, sale: null };
  pass: Json = {};
  brand: Json | null = LOOK;
  readonly asked: { method: string; path: string; body: Json; token: string }[] = [];

  async mount(page: Page): Promise<void> {
    await page.route(/\/api\/v1\/(?!orders)/, (route) => this.answer(route));
  }

  private async answer(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v1\//, "");
    const method = request.method();
    const body = (request.postDataJSON() ?? {}) as Json;
    this.asked.push({ method, path, body, token: request.headers()["authorization"]?.replace("Bearer ", "") ?? "" });
    const ok = (json: unknown, status = 200): Promise<void> => route.fulfill({ status, json });
    const refuse = (status: number, code: string): Promise<void> => route.fulfill({ status, json: { error: { code, message: "Refused.", hint: "" } } });
    const [, id = ""] = /^\w+\/([^/]+)/.exec(path) ?? [];
    switch (`${method} ${path.replace(id || "\u0000", "{id}")}`) {
      case "GET keys/{id}": return ok({ challenge: "easy.1.x", difficulty: 1 });
      case "POST keys": return ok({ apiKey: body["mode"] === "live" ? SHOP_KEY.replace("test", "live") : SHOP_KEY }, 201);
      case "GET merchant": return ok(this.account);
      case "PATCH merchant": return ok(Object.assign(this.account, body["brand"] === undefined ? body : { ...body, brand: body["brand"] && { ...body["brand"], hasLogo: Boolean(body["brand"].logo), halted: false } }));
      case "GET addresses": return ok({ pools: this.pools });
      case "POST addresses": this.pools[body["network"]] = { available: body["addresses"].length, busy: 0, used: 0 }; return ok({}, 201);
      case "GET watch-keys": return ok({ data: [] });
      case "GET products": return ok({ data: this.products });
      case "POST products": {
        const made = { id: `prd_${String(this.products.length).padStart(20, "0")}`, description: null, image: null, months: null, credits: null, delivers: null, archived: false, ...body, page: `${url.origin}/item#prd_x` };
        this.products.unshift(made);
        return ok(made, 201);
      }
      case "GET products/{id}": {
        const found = this.products.find((product) => product["id"] === id);
        return found ? ok({ ...found, coins: ["USDC"], card: false, delivers: found["delivers"] !== null, forSale: !found["archived"], seller: { ...LOOK, test: true } }) : refuse(404, "no_product");
      }
      case "POST products/{id}/buy": return ok({ payment: { id: "pay_1", status: "pending", checkoutUrl: `${url.origin}/pay#later` }, pass: PASS, product: {} }, 201);
      case "GET pass": return this.asked.at(-1)!.token === PASS ? ok(this.pass) : refuse(401, "invalid_pass");
      case "GET payments": return ok({ data: this.payments });
      case "POST payments/{id}/simulate": this.payments.find((payment) => payment["id"] === id)!["status"] = "paid"; return ok({});
      case "GET access": return ok({ data: this.access, next: null });
      case "PATCH access/{id}": return ok(Object.assign(this.access.find((row) => row["id"] === id)!, { revoked: body["revoked"], paid: !body["revoked"] }));
      case "GET webhooks": return ok({ data: this.webhooks });
      case "POST webhooks": this.webhooks.push({ id: "whk_1", main: false, name: null, events: null, waiting: 0, lastError: null, ...body }); return ok({ secret: "whsec_example" }, 201);
      case "GET check": return ok({ ready: true, problems: 0, findings: [...(Object.keys(this.pools).length ? [] : [{ code: "no_addresses", level: "advice", found: "", fix: "" }]), { code: "no_notices", level: "advice", found: "", fix: "" }] });
      case "GET license": return ok(this.license);
      case "GET brand": return this.brand ? ok(this.brand) : refuse(404, "no_brand");
      default: return refuse(404, "no_route");
    }
  }
}
