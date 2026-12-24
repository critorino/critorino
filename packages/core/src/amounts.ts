export class AmountError extends Error {
  override name = "AmountError";
}

interface ScaledDecimal {
  digits: bigint;
  scale: number;
}

const SIGNED_DECIMAL = /^-?(\d+\.?\d*|\.\d+)$/;
const POSITIVE_DECIMAL = /^(\d+\.?\d*|\.\d+)$/;

function numberToPlainString(value: number): string {
  if (!Number.isFinite(value)) throw new AmountError(`${value} is not a finite number.`);
  const text = String(value);
  const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/i.exec(text);
  if (!match) return text;
  const [, sign = "", whole = "", fraction = "", exponentText = "0"] = match;
  const exponent = Number(exponentText);
  const digits = `${whole}${fraction}`;
  const pointAt = whole.length + exponent;
  if (pointAt <= 0) return `${sign}0.${"0".repeat(-pointAt)}${digits}`;
  if (pointAt >= digits.length) return `${sign}${digits}${"0".repeat(pointAt - digits.length)}`;
  return `${sign}${digits.slice(0, pointAt)}.${digits.slice(pointAt)}`;
}

function toPlainString(value: string | number): string {
  return typeof value === "number" ? numberToPlainString(value) : value.trim();
}

/**
 * "25,50" and "1.250,50" are 25.50 and 1250.50 in much of the world, and a phone set to Spanish offers no dot at all.
 * "1,250" can be read both ways, so it stays as it was typed, for the page to refuse.
 */
export function plainAmount(typed: string): string {
  const text = typed.replace(/[\s$]/g, "");
  const decimal = text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : ".";
  const group = decimal === "," ? "." : ",";
  if (text.includes(group)) return new RegExp(`^\\d{1,3}(?:\\${group}\\d{3})+\\${decimal}\\d+$`).test(text) ? text.replaceAll(group, "").replace(decimal, ".") : text;
  if (/^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})+$/.test(text)) return text.replaceAll(decimal, "");
  if (/^[1-9]\d{0,2},\d{3}$/.test(text) || text.indexOf(",") !== text.lastIndexOf(",")) return text;
  return text.replace(",", ".");
}

export function parseDecimal(value: string | number): ScaledDecimal {
  const text = toPlainString(value);
  if (!SIGNED_DECIMAL.test(text)) throw new AmountError(`"${String(value)}" is not a number.`);
  const negative = text.startsWith("-");
  const [whole = "", fraction = ""] = text.replace("-", "").split(".");
  const magnitude = BigInt(`${whole || "0"}${fraction}`);
  return { digits: negative ? -magnitude : magnitude, scale: fraction.length };
}

export function toAtomic(amount: string | number, decimals: number): bigint {
  const { digits, scale } = parseDecimal(amount);
  if (scale > decimals) throw new AmountError(`${String(amount)} has more precision than this token allows.`);
  return digits * 10n ** BigInt(decimals - scale);
}

export function parseAmountToAtomic(input: unknown, decimals: number): bigint | null {
  const text = String(input ?? "").trim();
  if (!POSITIVE_DECIMAL.test(text)) return null;
  const [whole = "", fraction = ""] = text.split(".");
  if (fraction.length > decimals) return null;
  const atomic = BigInt(`${whole || "0"}${fraction.padEnd(decimals, "0")}`);
  return atomic > 0n ? atomic : null;
}

export function formatAtomic(atomic: bigint, decimals: number): string {
  const negative = atomic < 0n;
  const digits = (negative ? -atomic : atomic).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals > 0 ? digits.slice(digits.length - decimals).replace(/0+$/, "") : "";
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

export function divideRoundingUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new AmountError("Cannot divide by zero or a negative amount.");
  if (numerator <= 0n) return numerator / denominator;
  return (numerator + denominator - 1n) / denominator;
}

export function convertRoundingUp(
  amount: bigint,
  amountDecimals: number,
  price: string | number,
  resultDecimals: number,
): bigint {
  const { digits: priceDigits, scale: priceScale } = parseDecimal(price);
  if (priceDigits <= 0n) throw new AmountError("The price must be greater than zero.");
  const numerator = amount * 10n ** BigInt(priceScale + resultDecimals);
  const denominator = priceDigits * 10n ** BigInt(amountDecimals);
  return divideRoundingUp(numerator, denominator);
}
