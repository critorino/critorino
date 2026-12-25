import { esploraClient, sweepBitcoin } from "@critorino/chains/bitcoin";
import { gasOffer, offerCeiling, openEvm, sweepEvm } from "@critorino/chains/evm";
import { importedBitcoinKey, importedEvmKey, importedTronKey, type SpendingKey } from "@critorino/chains/keys";
import { importedSolanaKey } from "@critorino/chains/solana";
import { sweepSolana } from "@critorino/chains/solana-send";
import { DEFAULT_FEE_LIMIT_SUN, fundAndActivate, sweepTron, tronClient } from "@critorino/chains/tron";
import { normalizeAddress } from "@critorino/chains/addresses";
import type { SweepEntry } from "@critorino/chains/types";
import { parseAmountToAtomic } from "@critorino/core/amounts";
import { selectForConsolidation } from "@critorino/core/consolidate";
import { decimalsFor, explorerLink, type Network } from "@critorino/core/networks";
import type { NetworkId } from "@critorino/core/paylink";
import { centsUp, recipientCheck } from "@critorino/core/spending";

import { byId, typedAmount } from "../lib/dom.ts";
import { approveTransfer, native, nativeSigner, NotApproved } from "../lib/native.ts";
import { el, link, renderTable, shortText, type Cell } from "../lib/table.ts";
import { ctx, ensurePrices, formatAmount, refresh, saveNow, usdValue, whileSending } from "./context.ts";
import { watches } from "./scan.ts";
import { closeOnBackdrop, confirmAction } from "./dialogs.ts";
import { dollars, noteSpent, savedState } from "./saved-keys.ts";
import { signingFields, type Signing } from "./signing.ts";
import type { AddressBalance } from "./storage.ts";

type Source = "mine" | "other";

interface Prepared {
  network: Network;
  asset: string;
  token: string | null;
  decimals: number;
  destination: string;
  keys: SpendingKey[];
  feeWallet: SpendingKey | null;
  amounts: Map<string, bigint> | null;
  amountSats: bigint | null;
  feeRate: number | null;
  signature: string;
}

let source: Source = "mine";
let all = false;
let signing: Signing;
let checked: { signature: string; maxGasPriceWei: bigint | null; needsFunding: SweepEntry[]; bitcoinFee: bigint | null } | null = null;

function field<T extends HTMLElement = HTMLInputElement>(id: string): T {
  return byId<T>(id);
}

function setError(message: string): void {
  byId("move-error").textContent = message;
}

function currentNetwork(): Network | undefined {
  return ctx().networks.find((network) => network.id === chosenPair()[0]);
}

const chosenPair = (): string[] => field<HTMLSelectElement>("move-what").value.split(":");
const currentAsset = (): string => chosenPair()[1] ?? "";
const pair = (network: string, asset: string): string => `${network}:${asset}`;

function held(network: Network, asset: string): bigint {
  return sourcesFor(network, asset).reduce((sum, row) => sum + BigInt(row.assets[asset] ?? "0"), 0n);
}

function sourcesFor(network: Network, asset: string): AddressBalance[] {
  return (ctx().vault.data.scan?.rows ?? []).filter((row) => row.network === network.id && row.assets[asset] && row.assets[asset] !== "0");
}

/** Every coin with its network as one choice. In this wallet, the ones it holds come first, the most valuable on top. */
function fillWhat(prefer?: string): void {
  const keys = ctx().vault.data.keys;
  const select = field<HTMLSelectElement>("move-what");
  const before = prefer ?? select.value;
  const mine = source === "mine";
  const choices = ctx().networks
    .filter((network) => !network.receiveOnly && (!mine || (keys && watches(keys, network))))
    .flatMap((network) => [...network.nativeAssets, ...Object.keys(network.tokens)].map((asset) => {
      const decimals = decimalsFor(network, asset);
      const amount = mine ? held(network, asset) : 0n;
      const option = new Option(`${asset} on ${network.label}`, pair(network.id, asset));
      option.dataset["title"] = asset;
      option.dataset["detail"] = network.recoveryOnly ? `on ${network.label} (recovery)` : `on ${network.label}`;
      if (mine && ctx().vault.data.scan) option.dataset["note"] = amount ? formatAmount(amount, decimals) : "None";
      return { option, amount, worth: amount ? usdValue(amount, decimals, asset) ?? 0 : 0 };
    }));
  choices.sort((a, b) => b.worth - a.worth || Number(b.amount > 0n) - Number(a.amount > 0n));
  select.replaceChildren(...choices.map(({ option }) => option));
  if (choices.some(({ option }) => option.value === before)) select.value = before;
  renderSources();
}

function setAll(next: boolean): void {
  all = next;
  document.querySelectorAll("[data-move-all]").forEach((button) => button.setAttribute("aria-pressed", String((button.getAttribute("data-move-all") === "yes") === next)));
  field("move-amount").value = "";
  renderSources();
}

function renderSources(): void {
  invalidate();
  signing.arrange();
  const network = currentNetwork();
  const asset = currentAsset();
  field("move-feerate-field").hidden = network?.kind !== "BITCOIN";
  if (!network) return;
  const mine = source === "mine";
  const rows = sourcesFor(network, asset);
  const decimals = decimalsFor(network, asset);
  const total = held(network, asset);
  const amount = field("move-amount");
  amount.readOnly = all;
  amount.placeholder = all ? "All of it" : "0";
  if (all) amount.value = mine && total ? formatAmount(total, decimals) : "";
  byId("move-sources").textContent = !mine ? ""
    : !ctx().vault.data.scan ? "Refresh balances first, so the console knows which addresses hold funds."
    : rows.length ? `You have ${formatAmount(total, decimals)} ${asset} on ${network.label}, in ${rows.length} address${rows.length === 1 ? "" : "es"}, as of the last refresh.`
    : `No address of this wallet held ${asset} on ${network.label} at the last refresh.`;
  byId("move-to-label").textContent = `Send to this ${network.label} address`;
  const native = network.nativeAssets[0] ?? "";
  byId("move-gas").textContent = network.nativeAssets.includes(asset)
    ? `${asset} is ${network.label}'s own coin. The network fee is paid from it${all ? ", so a little less arrives" : ", on top of the amount"}.`
    : `${asset} is a token. The network fee is paid in ${native}, not in ${asset}, ${mine ? "and address 0 covers it. Keep a little there." : `so that address needs a little ${native}.`}`;
  renderWorth();
}

function renderWorth(): void {
  const network = currentNetwork();
  const asset = currentAsset();
  let usd: number | null = null;
  if (network) {
    const decimals = decimalsFor(network, asset);
    const amount = all ? (source === "mine" ? held(network, asset) : null) : parseAmountToAtomic(typedAmount("move-amount"), decimals);
    usd = amount ? usdValue(amount, decimals, asset) : null;
  }
  byId("move-worth").textContent = usd === null ? "" : `About ${dollars(centsUp(usd))}`;
}

function invalidate(): void {
  checked = null;
  field<HTMLButtonElement>("move-send").disabled = true;
}

/** What the transfer is worth in cents, or null when there is no price to tell. */
function worth(plan: Prepared): number | null {
  const sending = plan.amountSats ?? (plan.amounts ? [...plan.amounts.values()] : sourcesFor(plan.network, plan.asset).map((row) => BigInt(row.assets[plan.asset] ?? "0"))).reduce((sum, value) => sum + value, 0n);
  const usd = usdValue(sending, plan.decimals, plan.asset);
  return usd === null ? null : centsUp(usd);
}

function showRecipient(address: string): void {
  const note = byId("move-recipient");
  const found = recipientCheck(ctx().vault.data.recipients, address);
  note.hidden = found.state === "known";
  note.className = found.state === "alike" ? "notice notice-danger" : "notice";
  note.textContent = found.state === "alike"
    ? `Stop and compare every character. This address starts and ends like one you used before, but it is a different one: ${found.other}. Scammers send small amounts from addresses like this so that you copy the wrong one.`
    : "You have not sent to this address before. Check it with the person you are paying.";
}

function setSource(next: Source): void {
  source = next;
  document.querySelectorAll("[data-move-source]").forEach((button) => button.setAttribute("aria-pressed", String(button.getAttribute("data-move-source") === next)));
  document.querySelectorAll<HTMLElement>("[data-move-panel]").forEach((panel) => { panel.hidden = panel.dataset["movePanel"] !== next; });
  byId("move-other-address-field").hidden = !native();
  byId("move-other-key-field").hidden = Boolean(native());
  if (all) field("move-amount").value = "";
  fillWhat();
}

export function validDestination(network: Network, value: string): boolean {
  try {
    normalizeAddress(network.id as NetworkId, value, ctx().env);
    return true;
  } catch {
    return false;
  }
}

function prepare(): Prepared {
  const network = currentNetwork();
  if (!network) throw new Error("Choose the coin to send.");
  const asset = currentAsset();
  const token = network.nativeAssets.includes(asset) ? null : network.tokens[asset] ?? null;
  const decimals = decimalsFor(network, asset);
  const destination = field("move-to").value.trim();
  normalizeAddress(network.id as NetworkId, destination, ctx().env);
  if (destination !== field("move-to-2").value.trim()) throw new Error("The two destination addresses differ.");
  const mainnet = ctx().env === "mainnet";
  const amountText = all ? "" : typedAmount("move-amount");
  if (!all && !amountText) throw new Error(`Write how much ${asset} to send, or choose All of it.`);
  const amount = amountText ? parseAmountToAtomic(amountText, decimals) : null;
  if (amountText && (amount === null || amount <= 0n)) throw new Error("Write the amount as a plain number, for example 1250.50.");
  const feeText = field("move-feerate").value.trim();
  const feeRate = feeText ? Number(feeText) : null;
  if (feeRate !== null && (!Number.isFinite(feeRate) || feeRate <= 0)) throw new Error("The fee rate must be a positive number.");

  let keys: SpendingKey[];
  let feeWallet: SpendingKey | null = null;
  let amounts: Map<string, bigint> | null = null;
  if (source === "mine") {
    const rows = sourcesFor(network, asset);
    if (!rows.length) throw new Error(`No watched address holds ${asset} on ${network.label}. Refresh balances first.`);
    let chosen = rows;
    if (amount !== null && network.kind !== "BITCOIN") {
      const total = held(network, asset);
      if (amount > total) throw new Error(`You have ${formatAmount(total, decimals)} ${asset} on ${network.label}, less than this. Enter a smaller amount or choose All of it.`);
      const picked = selectForConsolidation(rows.map((row) => ({ ...row, raw: BigInt(row.assets[asset] ?? "0") })), amount);
      chosen = picked.selected;
      amounts = new Map(picked.selected.map((entry) => [entry.address, entry.sendAtomic]));
    }
    keys = chosen.map((row) => signing.keyAt(network, row.index));
    if (token || network.kind === "TRON") feeWallet = signing.keyAt(network, 0);
  } else {
    const secret = field<HTMLTextAreaElement>("move-other-key").value.trim();
    if (!secret && !native()) throw new Error("Paste the private key of the outside address.");
    keys = [native() ? { index: null, address: normalizeAddress(network.id as NetworkId, field("move-other-address").value, ctx().env), privateKey: "", signer: nativeSigner }
      : network.kind === "BITCOIN" ? importedBitcoinKey(secret, mainnet)
      : network.kind === "TRON" ? importedTronKey(secret)
      : network.kind === "SOLANA" ? importedSolanaKey(secret)
      : importedEvmKey(secret)];
    if (amount !== null && network.kind !== "BITCOIN") amounts = new Map([[keys[0]?.address ?? "", amount]]);
  }
  const signature = JSON.stringify([source, signing.usingSaved(), network.id, asset, destination, all, amountText, feeText, keys.map((key) => key.address)]);
  return { network, asset, token, decimals, destination, keys, feeWallet, amounts, amountSats: network.kind === "BITCOIN" ? amount : null, feeRate, signature };
}

async function run(plan: Prepared, dryRun: boolean, maxGasPriceWei: bigint | null): Promise<{ entries: SweepEntry[]; fee: string | null; gasPrice: bigint | null; bitcoinFee: bigint | null }> {
  const { network } = plan;
  if (network.kind === "BITCOIN") {
    const swept = await sweepBitcoin({ client: esploraClient(network.rpcUrls), keys: plan.keys, destination: plan.destination, mainnet: ctx().env === "mainnet", amountSats: plan.amountSats, feeRate: plan.feeRate, dryRun });
    const entries: SweepEntry[] = [{
      index: null,
      address: `${plan.keys.length} address${plan.keys.length === 1 ? "" : "es"}`,
      status: dryRun ? "simulated" : swept.reportedTxid ? "sent" : "failed",
      asset: "BTC",
      amountAtomic: swept.plan.sendSats.toString(),
      ...(dryRun ? {} : { txHash: swept.reportedTxid ?? swept.signed.txid }),
      ...(dryRun || swept.reportedTxid ? {} : { unsure: true, reason: "No answer came back." }),
    }];
    return { entries, fee: `Network fee ${formatAmount(swept.plan.feeSats, 8)} BTC at ${swept.plan.feeRate} sat/vB`, gasPrice: null, bitcoinFee: swept.plan.feeSats };
  }
  if (network.kind === "SOLANA") {
    const entries = await sweepSolana({
      urls: network.rpcUrls,
      keys: plan.keys,
      destination: plan.destination,
      mint: plan.token,
      decimals: plan.decimals,
      asset: plan.asset,
      feeWallet: plan.feeWallet,
      dryRun,
      ...(plan.amounts ? { amounts: plan.amounts } : {}),
    });
    return { entries, fee: dryRun ? "Each transfer was run through the network's simulator. Fees are paid in SOL; for tokens, by address 0." : null, gasPrice: null, bitcoinFee: null };
  }
  if (network.kind === "TRON") {
    const entries = await sweepTron({ client: tronClient(network.rpcUrls), keys: plan.keys, destination: plan.destination, contract: plan.token, ...(plan.amounts ? { amounts: plan.amounts } : {}), dryRun });
    return { entries, fee: null, gasPrice: null, bitcoinFee: null };
  }
  if (network.chainId === null) throw new Error(`${network.label} has no RPC endpoint configured.`);
  const provider = await openEvm(network.rpcUrls, network.chainId);
  const { price: gasPrice } = await gasOffer(provider);
  const entries = await sweepEvm({
    provider,
    chainId: network.chainId,
    keys: plan.keys,
    destination: plan.destination,
    token: plan.token,
    asset: plan.asset,
    feeWallet: plan.feeWallet,
    dryRun,
    ...(plan.amounts ? { amounts: plan.amounts } : {}),
    ...(maxGasPriceWei ? { maxGasPriceWei } : {}),
  });
  const most = entries.reduce((max, entry) => (BigInt(entry.feeAtomic ?? 0) > max ? BigInt(entry.feeAtomic ?? 0) : max), 0n);
  return { entries, fee: most > 0n ? `Network fee: at most ${formatAmount(most, 18)} ${network.nativeAssets[0]} for each transfer.` : null, gasPrice, bitcoinFee: null };
}

/** The most the phone lets one transaction pay in fees. */
export function feeCeiling(network: Network, token: string | null, maxGasPriceWei: bigint | null, bitcoinFee: bigint | null): bigint {
  if (network.kind === "TRON") return DEFAULT_FEE_LIMIT_SUN;
  if (network.kind === "SOLANA") return 0n;
  if (network.kind === "BITCOIN") return (bitcoinFee ?? 0n) * 2n;
  // On Arbitrum the gas also pays for writing on Ethereum.
  const [coin, transfer] = network.id === "ARBITRUM" ? [300_000n, 1_000_000n] : [60_000n, 200_000n];
  return (maxGasPriceWei ?? 0n) * (token === null ? coin : transfer);
}

async function approveOnPhone(plan: Prepared, funding: { targets: { index: number; address: string }[]; each: bigint } | null): Promise<void> {
  const wallet = plan.feeWallet && plan.feeWallet.index !== null ? { index: plan.feeWallet.index, address: plan.feeWallet.address } : null;
  const maxFee = feeCeiling(plan.network, plan.token, checked?.maxGasPriceWei ?? null, checked?.bitcoinFee ?? null);
  const amount = plan.amountSats ?? (plan.amounts ? [...plan.amounts.values()].reduce((sum, value) => sum + value, 0n) : null);
  const cents = funding ? 0 : worth(plan);
  await approveTransfer({
    usd: cents === null ? null : (cents / 100).toFixed(2),
    mainnet: ctx().env === "mainnet",
    purpose: funding ? "fees" : "transfer",
    network: plan.network.id,
    asset: funding ? "TRX" : plan.asset,
    to: funding && wallet ? wallet.address : plan.destination,
    from: funding ? funding.targets : plan.keys.map((key) => ({ index: key.index ?? 0, address: key.address })),
    amount: funding ? "0" : amount?.toString() ?? null,
    ...(source === "other" ? { outside: true } : {}),
    maxFee: maxFee.toString(),
    feeWallet: wallet ? { ...wallet, maxEach: (funding ? funding.each : plan.network.kind === "EVM" ? maxFee : 0n).toString() } : null,
  });
}

function renderPlan(plan: Prepared, entries: readonly SweepEntry[], fee: string | null): void {
  const holder = byId("move-plan");
  const rows: Cell[][] = entries.map((entry) => [
    entry.index === null ? shortText(entry.address) : `${entry.index} · ${shortText(entry.address)}`,
    { text: entry.amountAtomic ? `${formatAmount(entry.amountAtomic, plan.decimals)} ${entry.asset ?? plan.asset}` : "-", className: "figure" },
    { text: entry.status === "simulated" ? "Ready" : entry.status === "sent" ? entry.confirmed === false ? "Sent, not confirmed" : "Sent" : entry.status === "skipped" ? "Skipped" : entry.unsure ? "Unsure" : "Failed", className: entry.status === "failed" ? "tag tag-danger" : entry.status === "sent" ? "tag tag-paid" : "tag" },
    entry.txHash ? link(entry.unsure ? "Look before sending it again" : shortText(entry.txHash, 10, 8), explorerLink(plan.network, "tx", entry.txHash)) : entry.unsure ? `It may have been sent. Look at the address on the blockchain before you send it again. ${entry.reason ?? ""}` : (entry.reason ?? ""),
  ]);
  const table = el("table", "table");
  renderTable(table, ["From", "Amount", "Result", "Detail"], rows, "Nothing to move.");
  const wrap = el("div", "table-wrap");
  wrap.append(table);
  holder.replaceChildren(...(fee ? [el("p", "hint", fee)] : []), wrap);
}

function wipeSecrets(): void {
  signing.wipe();
  field<HTMLTextAreaElement>("move-other-key").value = "";
}

/** The largest shortfall and a tenth more, since the fee can move before the transfer leaves. Never under 1 TRX. */
function fundingEach(entries: readonly SweepEntry[]): bigint {
  const most = entries.reduce((max, entry) => (entry.neededAtomic && BigInt(entry.neededAtomic) > max ? BigInt(entry.neededAtomic) : max), 0n);
  const each = ((most * 11n) / 10n + 99_999n) / 100_000n * 100_000n;
  return each > 1_000_000n ? each : 1_000_000n;
}

async function check(): Promise<void> {
  setError("");
  invalidate();
  byId("move-recipient").hidden = true;
  const button = field<HTMLButtonElement>("move-check");
  button.disabled = true;
  try {
    if (source === "mine") await signing.unlock(() => byId("move-plan").replaceChildren(el("p", "hint", "Opening the saved key...")));
    byId("move-plan").replaceChildren(el("p", "hint", "Checking with the network. Nothing is sent."));
    const plan = prepare();
    showRecipient(plan.destination);
    await ensurePrices();
    if (signing.usingSaved()) {
      const cents = worth(plan);
      const { left } = savedState();
      if (cents === null) throw new Error("There is no price for this coin right now, so the daily limit cannot be checked. Use the 12 words.");
      if (cents > left) throw new Error(`This is about ${dollars(cents)}, and ${dollars(left)} of today's limit is left. Use the 12 words for it.`);
    }
    const { entries, fee, gasPrice, bitcoinFee } = await run(plan, true, null);
    renderPlan(plan, entries, fee);
    const ready = entries.filter((entry) => entry.status === "simulated");
    const needsFunding = entries.filter((entry) => entry.needsActivation || entry.neededAtomic);
    const canFund = needsFunding.length > 0 && plan.feeWallet !== null && plan.network.kind === "TRON";
    if (canFund) {
      const itself = needsFunding.find((entry) => entry.address === plan.feeWallet?.address);
      if (itself) throw new Error(`Address 0 pays the fees and ${itself.reason ?? "needs TRX"}. Send TRX to ${itself.address} first.`);
      setError(`${needsFunding.length} address${needsFunding.length === 1 ? " needs" : "es need"} TRX for fees first. Send gives them ${formatAmount(fundingEach(needsFunding), 6)} TRX each from address 0. Then check again.`);
    }
    if (!ready.length && !canFund) return;
    checked = { signature: plan.signature, maxGasPriceWei: gasPrice ? offerCeiling(gasPrice) : null, needsFunding, bitcoinFee };
    field<HTMLButtonElement>("move-send").disabled = false;
  } catch (error) {
    byId("move-plan").replaceChildren();
    setError(error instanceof Error ? error.message : String(error));
  } finally {
    button.disabled = false;
  }
}

async function send(): Promise<void> {
  setError("");
  try {
    const plan = prepare();
    if (!checked || checked.signature !== plan.signature) {
      invalidate();
      throw new Error("Something changed since the check. Check again before sending.");
    }
    const funding = plan.network.kind === "TRON" && checked.needsFunding.length > 0 && plan.feeWallet;
    const amount = plan.amounts ? [...plan.amounts.values()].reduce((sum, value) => sum + value, 0n) : null;
    const what = funding
      ? `Send ${formatAmount(fundingEach(checked.needsFunding), 6)} TRX from address 0 to ${checked.needsFunding.length === 1 ? "1 address so it can pay its own fee" : `each of ${checked.needsFunding.length} addresses so they can pay their own fees`}.`
      : `Send ${amount === null ? "everything" : `${formatAmount(amount, plan.decimals)}`} ${plan.asset} from ${plan.keys.length} address${plan.keys.length === 1 ? "" : "es"} to ${plan.destination} on ${plan.network.label}.`;
    const each = fundingEach(checked.needsFunding);
    const targets = checked.needsFunding.map((entry) => ({ index: entry.index ?? 0, address: entry.address }));
    const alike = !funding && recipientCheck(ctx().vault.data.recipients, plan.destination).state === "alike";
    if (native()) await approveOnPhone(plan, funding ? { targets, each } : null);
    else if (!(await confirmAction(alike ? "This address is not the one you used before" : "Send now?", `${what} Blockchain transfers cannot be reversed.`, "Send"))) return;
    field<HTMLButtonElement>("move-send").disabled = true;
    // Counted before sending: a transfer that fails halfway may still have left.
    if (signing.usingSaved() && !funding) await noteSpent(worth(plan) ?? 0);
    byId("move-plan").replaceChildren(el("p", "hint", "Sending. Keep this tab open."));
    if (funding && plan.feeWallet) {
      const { feeWallet } = plan;
      const entries = await whileSending(() => fundAndActivate({ client: tronClient(plan.network.rpcUrls), feeWallet, targets, amountSun: each, dryRun: false }));
      renderPlan({ ...plan, asset: "TRX", decimals: 6 }, entries, null);
      checked = null;
      setError("Funding sent. Check again once it confirms, then send the tokens.");
      return;
    }
    const { maxGasPriceWei } = checked;
    const { entries, fee } = await whileSending(() => run(plan, false, maxGasPriceWei));
    renderPlan(plan, entries, fee);
    checked = null;
    const { data } = ctx().vault;
    if (entries.some((entry) => entry.status === "sent") && recipientCheck(data.recipients, plan.destination).state !== "known") {
      data.recipients.push(plan.destination);
      await saveNow();
    }
    wipeSecrets();
    signing.arrange();
    void refresh();
  } catch (error) {
    if (!(error instanceof NotApproved)) setError(error instanceof Error ? error.message : String(error));
  } finally {
    native()?.close();
  }
}

export interface MovePrefill {
  networkId: string;
  asset: string;
  amount: string;
  note: string;
}

export function openMove(prefill?: MovePrefill): void {
  const dialog = byId<HTMLDialogElement>("move-dialog");
  setError("");
  signing.reset();
  byId("move-recipient").hidden = true;
  byId("move-plan").replaceChildren();
  const note = byId("move-note");
  note.textContent = prefill?.note ?? "";
  note.hidden = !prefill;
  if (prefill) {
    source = "mine";
    field("move-to").value = "";
    field("move-to-2").value = "";
  }
  setAll(false);
  // Opens on what is worth the most, which comes first, instead of on a coin it may not hold.
  field<HTMLSelectElement>("move-what").replaceChildren();
  setSource(source);
  if (prefill) {
    fillWhat(pair(prefill.networkId, prefill.asset));
    field("move-amount").value = prefill.amount;
    renderWorth();
  }
  dialog.showModal();
}

export function bindMove(): void {
  const dialog = byId<HTMLDialogElement>("move-dialog");
  signing = signingFields("move", () => (source === "mine" ? currentNetwork()?.kind ?? null : null), invalidate);
  closeOnBackdrop(dialog, wipeSecrets);
  dialog.addEventListener("close", () => {
    wipeSecrets();
    invalidate();
  });
  dialog.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
  document.querySelectorAll<HTMLButtonElement>("[data-move-source]").forEach((button) => {
    button.addEventListener("click", () => setSource(button.dataset["moveSource"] === "other" ? "other" : "mine"));
  });
  document.querySelectorAll<HTMLButtonElement>("[data-move-all]").forEach((button) => {
    button.addEventListener("click", () => setAll(button.dataset["moveAll"] === "yes"));
  });
  field<HTMLSelectElement>("move-what").addEventListener("change", renderSources);
  field("move-amount").addEventListener("input", renderWorth);
  for (const id of ["move-to", "move-to-2", "move-amount", "move-feerate", "move-other-key", "move-other-address"]) byId(id).addEventListener("input", invalidate);
  byId("move-check").addEventListener("click", () => void check());
  byId("move-send").addEventListener("click", () => void send());
  document.querySelectorAll("[data-move]").forEach((button) => button.addEventListener("click", () => openMove()));
}
