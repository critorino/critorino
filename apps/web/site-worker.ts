import { onRequest as pages } from "./functions/_middleware.ts";
import { onRequest as api, type Env } from "./functions/api/[[path]].ts";

/* The public site as one Cloudflare Worker, with the same answers as the Pages Functions. A Worker can be given its web
   address when it is deployed, and a Pages project cannot. Files are served before this runs, except at the addresses listed in
   site.jsonc. docs/DEPLOYMENT.md, "The public site". */

interface WorkerEnv extends Env {
  ASSETS: { fetch: typeof fetch };
}

export default {
  fetch(request: Request, env: WorkerEnv, context: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> | Response {
    const all = { request, env, waitUntil: (promise: Promise<unknown>) => context.waitUntil(promise), next: (): Promise<Response> => env.ASSETS.fetch(request) };
    return new URL(request.url).pathname.startsWith("/api/") ? api(all as unknown as Parameters<typeof api>[0]) : pages(all as unknown as Parameters<typeof pages>[0]);
  },
};
