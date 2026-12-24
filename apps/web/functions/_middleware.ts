import { searchSite, wantsMarkdown, type SearchIndex } from "@critorino/core/site-search";

/* The public site's extra answers for agents. A self-hosted console has no agents.json, so there it changes nothing.
   Which addresses reach this file is in _routes.json, written by the build. */

interface Env {
  ASSETS: { fetch: typeof fetch };
}

interface Agents {
  markdown: Record<string, string>;
}

const read = new Map<string, Promise<unknown>>();

function file<T>(env: Env, origin: string, name: string): Promise<T | null> {
  let found = read.get(name);
  if (!found) {
    found = env.ASSETS.fetch(new URL(`/${name}`, origin).href)
      .then((response) => (response.ok && response.headers.get("content-type")?.includes("json") ? response.json() : null))
      .catch(() => {
        read.delete(name);
        return null;
      });
    read.set(name, found);
  }
  return found as Promise<T | null>;
}

const markdown = (status: number, body: BodyInit | null, more: Record<string, string> = {}): Response =>
  new Response(body, { status, headers: { "content-type": "text/markdown; charset=utf-8", "x-content-type-options": "nosniff", ...more } });

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.pathname.startsWith("/api/")) return next();

  if (url.pathname === "/.well-known/search") {
    const index = await file<SearchIndex>(env, url.origin, "search.json");
    if (!index) return next();
    const query = url.searchParams.get("q")?.trim();
    const open = { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" };
    return query ? markdown(200, searchSite(index, query), open) : markdown(400, "Say what to look for: /.well-known/search?q=fees\n", open);
  }

  const page = (await file<Agents>(env, url.origin, "agents.json"))?.markdown[url.pathname];
  if (!page) return next();
  const found = wantsMarkdown(request.headers.get("accept")) ? await env.ASSETS.fetch(new URL(`/${page}`, url.origin).href) : null;
  const html = found?.ok ? null : await next();
  const answer = html ? new Response(html.body, html) : markdown(200, found?.body ?? null);
  answer.headers.append("vary", "Accept");
  return answer;
};
