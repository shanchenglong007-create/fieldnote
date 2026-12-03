import type { Cited, Memo, Source } from "./types";

function footnote(sourceId: string, sources: Source[]): string {
  const index = sources.findIndex((source) => source.id === sourceId);
  return index >= 0 ? `[^${index + 1}]` : "";
}

function cell(cited: Cited, sources: Source[]): string {
  return `${cited.text}${footnote(cited.sourceId, sources)}`;
}

export function memoToMarkdown(memo: Memo): string {
  const title = memo.symbol ?? memo.name ?? memo.mint;
  const lines: string[] = [
    `# Fieldnote: ${title}`,
    "",
    memo.summary,
    "",
    `Mint: \`${memo.mint}\``,
    `Written: ${memo.generatedAt}`,
    "",
    "Data by [CoinGecko API](https://www.coingecko.com/en/api).",
    "",
    "## Flags",
    "",
  ];
  for (const flag of memo.flags) {
    lines.push(`- **${flag.level}.** ${flag.title}. ${flag.detail}`);
  }
  lines.push(
    "",
    "## Price and liquidity",
    "",
    `- Price: ${cell(memo.price, memo.sources)}`,
    `- 24h change, top pool: ${cell(memo.change24h, memo.sources)}`,
    `- Market cap: ${cell(memo.marketCap, memo.sources)}`,
    `- FDV: ${cell(memo.fdv, memo.sources)}`,
    `- 24h volume: ${cell(memo.volume24h, memo.sources)}`,
    `- Token reserve: ${cell(memo.tokenReserve, memo.sources)}`,
    `- Top pool reserve${memo.topPoolName ? ` (${memo.topPoolName})` : ""}: ${cell(memo.topPoolReserve, memo.sources)}`,
    "",
    "## Price history",
    "",
    memo.historyProse,
    "",
    "## Pools",
    "",
    memo.poolsProse,
    "",
  );
  if (memo.pools.length) {
    lines.push("| Pool | DEX | Reserve | 24h volume | 24h change |", "| --- | --- | --- | --- | --- |");
    for (const pool of memo.pools) {
      lines.push(
        `| ${pool.name} | ${pool.dex} | ${cell(pool.reserve, memo.sources)} | ${cell(pool.volume, memo.sources)} | ${cell(pool.change, memo.sources)} |`,
      );
    }
    lines.push("");
  }
  lines.push("## Holders", "", memo.holdersProse, "");
  if (memo.holders.length) {
    lines.push("| Rank | Address | Label | Amount | Share | Value |", "| --- | --- | --- | --- | --- | --- |");
    for (const holder of memo.holders) {
      lines.push(
        `| ${holder.rank} | \`${holder.address}\` | ${holder.label} | ${holder.amount} | ${cell(holder.percentage, memo.sources)} | ${cell(holder.value, memo.sources)} |`,
      );
    }
    lines.push("");
  }
  lines.push("## Largest token accounts on Solana", "", memo.largestProse, "");
  lines.push("## Security", "", memo.securityProse, "");
  lines.push("| Check | CoinGecko | Solana mint account |", "| --- | --- | --- |");
  for (const row of memo.security) {
    lines.push(`| ${row.check} | ${row.coingecko} | ${row.solana} |`);
  }
  lines.push("", "## Same-category pools", "", memo.comparablesProse, "");
  lines.push("## CoinGecko category peers", "", memo.peersProse, "");
  lines.push("## Rules", "");
  for (const rule of memo.rules) lines.push(`- ${rule}`);
  lines.push("", "## Sources", "");
  memo.sources.forEach((source, index) => {
    lines.push(
      `[^${index + 1}]: ${source.provider} ${source.method} \`${source.path}\` · HTTP ${source.status ?? "—"} · ${source.fetchedAt}${source.error ? ` · ${source.error}` : ""}`,
    );
  });
  lines.push("", "Fieldnote does not trade and does not move funds.");
  return lines.join("\n");
}
