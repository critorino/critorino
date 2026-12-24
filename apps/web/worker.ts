import { onRequest, type Env } from "./functions/api/[[path]].ts";

/* The same answers as the Pages Functions, for a Worker. Files are served before this runs, except under /api. */

interface WorkerEnv extends Env {
  ASSETS: { fetch: typeof fetch };
}

export default {
  async fetch(request: Request, env: WorkerEnv, context: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    const { pathname } = new URL(request.url);
    const next = (): Promise<Response> => env.ASSETS.fetch(request);
    if (pathname.startsWith("/api/")) return onRequest({ request, env, waitUntil: (promise: Promise<unknown>) => context.waitUntil(promise), next } as unknown as Parameters<typeof onRequest>[0]);
    // There is no console here, so the first page is the one that makes payment links.
    if (pathname === "/") return Response.redirect(new URL("/request", request.url).href, 302);
    return next();
  },
};
