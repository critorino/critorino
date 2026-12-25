import { mountSwap } from "../exchange/swap.ts";
import { bindMenus } from "../lib/dom.ts";
import { mountIcons } from "../lib/icons.ts";
import { ownDevice } from "../lib/recent.ts";
import { rampApiFrom, servedConfig } from "../lib/site.ts";
import { mountToolLinks } from "../lib/tools.ts";

async function start(): Promise<void> {
  mountIcons();
  bindMenus();
  const served = await servedConfig();
  const form = mountSwap({ remember: ownDevice(served) }, new URLSearchParams(window.location.hash.slice(1)));
  const api = rampApiFrom(served);
  await form.open(api, await mountToolLinks(api)).catch(() => undefined);
}

void start();
