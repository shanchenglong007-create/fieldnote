export type Snapshot = {
  generatedAt: string;
  priceUsd: number | null;
  tokenReserveUsd: number | null;
  holderCount: number | null;
  top10Share: number | null;
};

export type Delta = {
  label: string;
  previous: number;
  next: number;
  change: number;
};

const FIELDS: { key: keyof Omit<Snapshot, "generatedAt">; label: string }[] = [
  { key: "priceUsd", label: "Price" },
  { key: "tokenReserveUsd", label: "Token reserve" },
  { key: "holderCount", label: "Holders" },
  { key: "top10Share", label: "Top-10 share" },
];

export function diffSnapshots(previous: Snapshot, next: Snapshot): Delta[] {
  const deltas: Delta[] = [];
  for (const field of FIELDS) {
    const before = previous[field.key];
    const after = next[field.key];
    if (before == null || after == null) continue;
    if (!Number.isFinite(before) || !Number.isFinite(after)) continue;
    deltas.push({
      label: field.label,
      previous: before,
      next: after,
      change: after - before,
    });
  }
  return deltas;
}
