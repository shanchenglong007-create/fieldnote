import type { Memo } from "./types";

export function buildReceiptMessage(memo: Memo): string {
  const lines = [
    "Fieldnote read receipt",
    `mint: ${memo.mint}`,
    `generated_at: ${memo.generatedAt}`,
    `price: ${memo.price.text}`,
    `token_reserve: ${memo.tokenReserve.text}`,
    `top_pool_reserve: ${memo.topPoolReserve.text}`,
    `top_10_share: ${memo.top10Share.text}`,
    `holder_count: ${memo.holderCount.text}`,
    `flags: ${memo.flags
      .filter((flag) => flag.level === "flag")
      .map((flag) => flag.title)
      .join("; ") || "none"}`,
    "This signature does not move tokens.",
  ];
  return lines.join("\n");
}
