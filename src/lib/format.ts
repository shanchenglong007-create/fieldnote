export const NOT_RETURNED = "not returned";

export function parseNum(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function formatUsd(value: number): string {
  const abs = Math.abs(value);
  let digits = 2;
  if (abs > 0 && abs < 1) {
    const exp = Math.ceil(-Math.log10(abs));
    digits = Math.min(12, exp + 2);
  }
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Math.min(2, digits),
    maximumFractionDigits: digits,
  });
}

export function formatPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

export function formatCount(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function formatDay(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

export function formatRawSupply(raw: string, decimals: number): string {
  const negative = raw.startsWith("-");
  const digits = negative ? raw.slice(1) : raw;
  if (!/^\d+$/.test(digits) || decimals < 0 || decimals > 18) return raw;
  const base = 10n ** BigInt(decimals);
  const value = BigInt(digits);
  const whole = value / base;
  const fraction = value % base;
  const wholeText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fractionText = fraction
    .toString()
    .padStart(decimals, "0")
    .slice(0, 4)
    .replace(/0+$/, "");
  return `${negative ? "-" : ""}${wholeText}${fractionText ? `.${fractionText}` : ""}`;
}

export function sharePercent(amountRaw: string, supplyRaw: string): number | null {
  const amountDigits = amountRaw.split(".")[0]?.replace(/^\+/, "") ?? "";
  const supplyDigits = supplyRaw.split(".")[0]?.replace(/^\+/, "") ?? "";
  if (!/^\d+$/.test(amountDigits) || !/^\d+$/.test(supplyDigits)) return null;
  const supply = BigInt(supplyDigits);
  if (supply <= 0n) return null;
  const scaled = (BigInt(amountDigits) * 10_000n) / supply;
  return Number(scaled) / 100;
}

export function shortAddress(value: string): string {
  if (value.length <= 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export function citedNumber(
  value: number | null,
  sourceId: string,
  format: (value: number) => string,
): { value: number | null; text: string; sourceId: string } {
  if (value == null) return { value: null, text: NOT_RETURNED, sourceId };
  return { value, text: format(value), sourceId };
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}
