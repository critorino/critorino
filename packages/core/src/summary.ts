import { formatAtomic, toAtomic } from "./amounts.ts";
import {
  amountDue,
  currencyDecimals,
  lineItems,
  requestCurrency,
  type CoinId,
  type PaymentPayload,
} from "./paylink.ts";

export type Currency = CoinId | "USD";

export interface SummaryLine {
  name: string;
  quantity: number;
  unit: string;
  total: string;
}

export interface OrderSummary {
  currency: Currency;
  total: string;
  title: string | null;
  note: string | null;
  image: string | null;
  lines: SummaryLine[];
  adjustments: { label: string; amount: string }[];
}

const ADJUSTMENT_LABELS = [["s", "Shipping"], ["t", "Tax"], ["d", "Discount"]] as const;

export function formatMoney(amount: string, currency: Currency, locale = "en-US"): string {
  if (currency === "USD") {
    return new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(Number(amount));
  }
  const [whole = "0", fraction = ""] = amount.split(".");
  const grouped = new Intl.NumberFormat(locale, { useGrouping: true }).format(BigInt(whole));
  const separator = new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === "decimal")?.value ?? ".";
  return `${grouped}${fraction ? `${separator}${fraction}` : ""} ${currency}`;
}

export function requestedText(payload: PaymentPayload, locale = "en-US"): string {
  return formatMoney(amountDue(payload), requestCurrency(payload), locale);
}

export function orderSummary(payload: PaymentPayload, locale = "en-US"): OrderSummary {
  const currency = requestCurrency(payload);
  const decimals = currencyDecimals(currency);
  const money = (atomic: bigint): string => formatMoney(formatAtomic(atomic, decimals), currency, locale);
  return {
    currency,
    total: requestedText(payload, locale),
    title: payload.t ?? null,
    note: payload.d ?? null,
    image: payload.p ?? null,
    lines: lineItems(payload).map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unit: money(toAtomic(item.unit, decimals)),
      total: money(BigInt(item.quantity) * toAtomic(item.unit, decimals)),
    })),
    adjustments: ADJUSTMENT_LABELS
      .filter(([key]) => payload.x?.[key])
      .map(([key, label]) => ({
        label,
        amount: `${key === "d" ? "-" : ""}${money(toAtomic(payload.x?.[key] ?? "0", decimals))}`,
      })),
  };
}
