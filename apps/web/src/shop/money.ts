import { detectAddress } from "@critorino/chains/addresses";
import type { NetworkId } from "@critorino/core/paylink";

import { toast } from "../lib/dom.ts";
import { networkLabel } from "../lib/icons.ts";
import { explain, f, t } from "../lib/page-language.ts";
import type { Desk } from "./desk.ts";
import { button, confirmed, field, form, h, panel, problem, Say, tag, work } from "./ui.ts";

const KEY_NAMES: Record<string, string> = { EVM: "Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain", TRON: "TRON", BITCOIN: "Bitcoin" };

/** Where the money of this shop goes, and how many customers can pay at the same moment. */
export function moneyView(desk: Desk, holder: HTMLElement): void {
  const draw = (): void => moneyView(desk, holder);
  const reload = async (): Promise<void> => { await desk.load(); draw(); };
  const note = problem();
  const offered = desk.networks.map((network) => network.id as NetworkId);
  const box = h("textarea", { rows: 4, spellcheck: false, autocomplete: "off", placeholder: "0x...\nT..." });
  const found = h("p", { class: "hint", live: "polite" }, t("One on each line. The networks they work on are recognised."));
  const read = (): Map<NetworkId, string[]> => {
    const sorted = new Map<NetworkId, string[]>();
    for (const line of box.value.split(/[\s,;]+/).filter(Boolean)) {
      const { address, networks } = detectAddress(line, desk.env, offered);
      for (const network of networks) sorted.set(network, [...(sorted.get(network) ?? []), address]);
    }
    return sorted;
  };
  box.addEventListener("input", () => {
    try {
      const names = [...read().keys()].map((network) => desk.label(network));
      found.textContent = names.length ? f("They work on {networks}.", { networks: names.join(", ") }) : t("One on each line. The networks they work on are recognised.");
    } catch {
      found.textContent = t("One on each line. The networks they work on are recognised.");
    }
  });

  const stocked = desk.networks.filter((network) => desk.stock[network.id as NetworkId]);
  const remove = (id: NetworkId): HTMLButtonElement => {
    const act = button(t("Remove"), () => void (async () => {
      if (!(await confirmed(f("Remove your addresses on {network}?", { network: desk.label(id) }), t("Nobody can pay there until you add others. Addresses with a payment waiting stay until it ends."), t("Remove them")))) return;
      await work(act, note, async () => { await desk.ask("addresses", { method: "DELETE", body: { network: id } }); await reload(); });
    })(), "button-small button-quiet");
    return act;
  };
  const kind = h("select", {}, ...Object.entries(KEY_NAMES).map(([value, text]) => h("option", { value }, text)));
  const master = h("input", { spellcheck: false, autocomplete: "off", placeholder: "xpub..." });

  holder.replaceChildren(
    panel(t("Your addresses"), h("p", { class: "hint" }, t("Payments go straight to them. We never hold the money.")),
      stocked.length || desk.masters.length ? h("ul", { class: "shop-rows" },
        ...desk.masters.map((entry) => {
          const act = button(t("Remove"), () => void work(act, note, async () => { await desk.ask(`watch-keys/${entry.id}`, { method: "DELETE" }); await reload(); }), "button-small button-quiet");
          return h("li", {}, h("strong", {}, KEY_NAMES[entry.kind] ?? entry.kind), h("span", { class: "hint" }, t("A new address for every payment")), tag(t("No limit"), "tag-paid"), act);
        }),
        ...stocked.map((network) => {
          const { available, busy } = desk.stock[network.id as NetworkId]!;
          const one = network.id === "SOLANA";
          return h("li", {}, h("strong", {}, networkLabel(network.id, network.label)), h("span", { class: "hint" }, one ? t("One address is enough here") : available === 1 ? t("1 free address") : f("{count} free addresses", { count: available })),
            tag(one ? t("No limit") : available ? (busy ? f("{count} in use", { count: busy }) : t("Ready")) : t("All in use"), one || available ? "tag-paid" : "tag-warn"), remove(network.id as NetworkId));
        })) : null, note),
    panel(t("Add addresses"), form(t("Add them"), async () => {
      if (!box.value.trim()) throw new Say(t("Paste at least one address of your wallet."));
      let sorted: Map<NetworkId, string[]>;
      try {
        sorted = read();
      } catch (error) {
        throw new Say(explain(error));
      }
      for (const [network, addresses] of sorted) await desk.ask("addresses", { method: "POST", body: { network, addresses, reuse: true } });
      toast(t("Added."));
      await reload();
    }, field(t("Addresses of your own wallet"), box), found), h("p", { class: "notice" }, h("strong", {}, t("How many do I need?")), h("span", {}, t("Each one waits for one customer at a time: with three, three people can pay at the same moment. Most wallets let you create more. On Solana one is enough, because every payment there carries its own mark.")))),
    h("details", { class: "shop-more glass ticket" }, h("summary", {}, t("For busy shops: a master public key")),
      h("p", {}, t("It gives every payment a new address by itself, so you never run out. It cannot move your money, but it shows us every address of that account and its whole history.")),
      form(t("Connect it"), async () => {
        if (!master.value.trim()) throw new Say(t("Paste the extended public key of your wallet. It starts with xpub, zpub or tpub."));
        if (/^[xyz]prv|\s/.test(master.value.trim())) throw new Say(t("That is a private key or a phrase. Never paste it anywhere. The public one starts with xpub, zpub or tpub."));
        const { firstAddress } = await desk.ask<{ firstAddress: string }>("watch-keys", { method: "POST", body: { kind: kind.value, key: master.value.trim() } });
        await reload();
        toast(f("Connected. Check that {address} is the first receiving address in your wallet.", { address: `${firstAddress.slice(0, 10)}...${firstAddress.slice(-6)}` }));
      }, field(t("Networks"), kind), field(t("Extended public key"), master))),
  );
}
