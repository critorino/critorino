// Serves the Critorino console inside your own admin panel. See docs/ADMIN-PANEL.md.
// Works in any framework that uses the standard Request and Response (Next.js, Hono, Deno, Bun).

export interface AdminProxy {
  mount: string;
  critorino: string;
  secret: string;
  isAdmin: (request: Request) => Promise<boolean>;
  loginUrl: string;
}

const CONSOLE_HEADER = "x-critorino-console";
const CUSTOMER_PAGES = [/^\/pay(\/[A-Za-z0-9-]+)?$/, /^\/assets\/[\w.-]+$/, /^\/icons\/[\w.-]+$/, /^\/favicon\.(svg|ico)$/, /^\/api\/(config|prices|health)$/, /^\/api\/orders\/[A-Za-z0-9-]+$/];

export async function serveCritorino(request: Request, options: AdminProxy): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.slice(options.mount.length) || "/";
  const reading = request.method === "GET" || request.method === "HEAD";
  const forCustomers = reading && CUSTOMER_PAGES.some((pattern) => pattern.test(path));

  if (!forCustomers && !(await options.isAdmin(request))) {
    const wantsPage = (request.headers.get("accept") ?? "").includes("text/html");
    return wantsPage ? new Response(null, { status: 307, headers: { location: options.loginUrl } }) : new Response(null, { status: 401 });
  }

  const headers = new Headers({ accept: request.headers.get("accept") ?? "*/*" });
  const type = request.headers.get("content-type");
  if (type) headers.set("content-type", type);
  if (!forCustomers) headers.set(CONSOLE_HEADER, options.secret);

  const answer = await fetch(`${options.critorino}${options.mount}${path}${url.search}`, {
    method: request.method,
    headers,
    redirect: "manual",
    ...(reading ? {} : { body: await request.arrayBuffer() }),
  });
  const out = new Headers(answer.headers);
  for (const name of ["content-encoding", "content-length", "transfer-encoding", "connection"]) out.delete(name);
  return new Response(answer.body, { status: answer.status, headers: out });
}
