import { rampStatus, type RampStatus } from "@critorino/core/ramp";

/** Shows the links to Buy and Swap only where those services are on. Their places are kept meanwhile. */
export async function mountToolLinks(rampApi: string | null): Promise<RampStatus> {
  const status = rampApi ? await rampStatus(rampApi) : { buy: false, swap: false, elsewhere: false };
  for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-tool]"))) {
    const tool = link.dataset["tool"];
    if (tool === "buy" || tool === "swap") link.hidden = !status[tool];
  }
  for (const group of Array.from(document.querySelectorAll<HTMLElement>("[data-waiting]"))) {
    if (group.matches(".tool-tabs")) group.hidden = !status.buy && !status.swap;
    group.removeAttribute("data-waiting");
  }
  return status;
}
