import { RULE_TEXT, RULES } from "./constants";
import {
  NOT_RETURNED,
  citedNumber,
  formatCount,
  formatDay,
  formatPct,
  formatRawSupply,
  formatUsd,
} from "./format";
import type {
  Cited,
  Dossier,
  Flag,
  Memo,
  SecurityRow,
  Source,
  ToolResult,
} from "./types";

function authorityKind(value: string | null): "present" | "absent" | "unknown" {
  if (value == null) return "unknown";
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "unknown") return "unknown";
  if (["no", "none", "null", "false"].includes(normalized)) return "absent";
  return "present";
}

function rpcAuthorityKind(
  read: boolean,
  value: string | null,
): "present" | "absent" | "unknown" {
  if (!read) return "unknown";
  return value ? "present" : "absent";
}

function collectSources(dossier: Dossier): Source[] {
  const sources: Source[] = [];
  const push = (result: { source: Source } | null) => {
    if (result) sources.push(result.source);
  };
  push(dossier.mintAccount);
  push(dossier.market);
  push(dossier.info);
  push(dossier.ohlcv);
  push(dossier.holders);
  push(dossier.holdersChart);
  push(dossier.pools);
  push(dossier.category);
  push(dossier.peers);
  push(dossier.trend);
  push(dossier.largest);
  return sources;
}

function usd(value: number | null, sourceId: string): Cited {
  return citedNumber(value, sourceId, formatUsd);
}

function pct(value: number | null, sourceId: string): Cited {
  return citedNumber(value, sourceId, formatPct);
}

function historyProse(dossier: Dossier): string {
  const candles = dossier.ohlcv.data;
  const fallbackNote = dossier.ohlcv.source.path.includes("geckoterminal")
    ? " In no-key mode this history is the top pool's daily OHLCV from GeckoTerminal, not the token's own daily series."
    : "";
  if (!dossier.ohlcv.ok) {
    return `Daily OHLCV was not used. ${dossier.ohlcv.source.error ?? "The call failed."}`;
  }
  if (candles.length < 2) {
    return `CoinGecko returned ${candles.length} daily candle${candles.length === 1 ? "" : "s"}. A period return was not calculated.${fallbackNote}`;
  }
  const first = candles[0];
  const last = candles[candles.length - 1];
  if (!first || !last) return "A period return was not calculated.";
  let high = first;
  let low = first;
  for (const candle of candles) {
    if (candle.h > high.h) high = candle;
    if (candle.l < low.l) low = candle;
  }
  const moved =
    first.c === 0
      ? "A percent change was not calculated because the first close was 0."
      : `That is ${formatPct(((last.c - first.c) / first.c) * 100)} from the first close to the last close.`;
  return `Across ${candles.length} daily candles from ${formatDay(first.t)} to ${formatDay(last.t)}, the close moved from ${formatUsd(first.c)} to ${formatUsd(last.c)}. ${moved} The high was ${formatUsd(high.h)} on ${formatDay(high.t)} and the low was ${formatUsd(low.l)} on ${formatDay(low.t)}. The endpoint skips empty intervals, so this is the set of candles it returned, not a claim about every calendar day.${fallbackNote}`;
}

export function buildMemo(dossier: Dossier): Memo {
  const sources = collectSources(dossier);
  const market = dossier.market.data;
  const info = dossier.info.data;
  const mint = dossier.mintAccount.data;
  const mintRead = dossier.mintAccount.ok && mint != null;
  const marketId = dossier.market.source.id;
  const infoId = dossier.info.source.id;
  const poolId = dossier.pools.source.id;
  const holderId = dossier.holders.source.id;
  const largestId = dossier.largest.source.id;
  // Ranked by 24h volume first, then reserve: a pool can report an absurd
  // reserve (a junk pool once out-reserved SOL/USDC 400x), while volume is
  // much harder to fake. Same rule as the sibling Sentry Agent.
  const pools = dossier.pools.ok
    ? [...dossier.pools.data].sort(
        (a, b) =>
          (b.volume24hUsd ?? -1) - (a.volume24hUsd ?? -1) ||
          (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1),
      )
    : [];
  const topPool = pools[0] ?? null;

  const name = info?.name ?? market?.name ?? null;
  const symbol = info?.symbol ?? market?.symbol ?? null;
  const price = usd(market?.priceUsd ?? null, marketId);
  const change24h = pct(topPool?.priceChange24h ?? null, poolId);
  const marketCap = usd(market?.marketCapUsd ?? null, marketId);
  const fdv = usd(market?.fdvUsd ?? null, marketId);
  const volume24h = usd(market?.volume24hUsd ?? null, marketId);
  const tokenReserve = usd(market?.totalReserveUsd ?? null, marketId);
  const topPoolReserve = usd(topPool?.reserveUsd ?? null, poolId);
  const gtScore = citedNumber(info?.gtScore ?? null, infoId, (value) =>
    value.toLocaleString("en-US", { maximumFractionDigits: 2 }),
  );
  const holderCount = citedNumber(info?.holderCount ?? null, infoId, formatCount);
  const top10 = info?.distribution.find((item) => item.key === "top_10")?.pct ?? null;
  const top10Share = pct(top10, infoId);
  const developerHolding = pct(info?.developerHoldingPct ?? null, infoId);

  const flags: Flag[] = [];
  const cgMint = authorityKind(info?.mintAuthority ?? null);
  const rpcMint = rpcAuthorityKind(mintRead, mint?.mintAuthority ?? null);
  const cgFreeze = authorityKind(info?.freezeAuthority ?? null);
  const rpcFreeze = rpcAuthorityKind(mintRead, mint?.freezeAuthority ?? null);

  pushAuthorityFlag(flags, "Mint authority", cgMint, rpcMint, mint?.mintAuthority ?? null, [
    infoId,
    dossier.mintAccount.source.id,
  ]);
  pushAuthorityFlag(flags, "Freeze authority", cgFreeze, rpcFreeze, mint?.freezeAuthority ?? null, [
    infoId,
    dossier.mintAccount.source.id,
  ]);

  if (top10 == null) {
    flags.push({
      level: "note",
      title: "Top-10 share was not returned",
      detail: "The concentration rule was not applied.",
      sourceIds: [infoId],
    });
  } else if (top10 > RULES.top10SharePct) {
    flags.push({
      level: "flag",
      title: "Top 10 hold more than half of supply",
      detail: `CoinGecko reports a top-10 share of ${formatPct(top10)}. The rule flags a share above ${RULES.top10SharePct}%.`,
      sourceIds: [infoId],
    });
  } else {
    flags.push({
      level: "clear",
      title: "Top-10 share is within the rule",
      detail: `CoinGecko reports a top-10 share of ${formatPct(top10)}. The rule flags a share above ${RULES.top10SharePct}%.`,
      sourceIds: [infoId],
    });
  }

  pushThresholdFlag(
    flags,
    tokenReserve.value,
    RULES.thinTokenReserveUsd,
    "below",
    "Token reserve is thin",
    "Token reserve is above the thin-reserve rule",
    "Token reserve was not returned",
    marketId,
    (value) =>
      `total_reserve_in_usd is ${formatUsd(value)}. This figure is the reserve of the requested token only. The rule flags a reserve below ${formatUsd(RULES.thinTokenReserveUsd)}.`,
  );
  pushThresholdFlag(
    flags,
    topPoolReserve.value,
    RULES.thinPoolReserveUsd,
    "below",
    "Top pool reserve is thin",
    "Top pool reserve is above the thin-pool rule",
    "Top pool reserve was not returned",
    poolId,
    (value) =>
      `The top pool reserve_in_usd is ${formatUsd(value)}. That figure includes both tokens in the pair. The rule flags a reserve below ${formatUsd(RULES.thinPoolReserveUsd)}.`,
  );

  if (info?.honeypot === "true") {
    flags.push({
      level: "flag",
      title: "CoinGecko reports a honeypot",
      detail: "Token info returned is_honeypot true.",
      sourceIds: [infoId],
    });
  } else if (info?.honeypot === "false") {
    flags.push({
      level: "clear",
      title: "CoinGecko does not mark this as a honeypot",
      detail: "Token info returned is_honeypot false. That is CoinGecko's flag, not a guarantee.",
      sourceIds: [infoId],
    });
  } else {
    flags.push({
      level: "note",
      title: "Honeypot status is unknown",
      detail: "Token info did not return a true or false honeypot value. Unknown is not treated as clear.",
      sourceIds: [infoId],
    });
  }

  if (info?.developerHoldingPct == null) {
    flags.push({
      level: "note",
      title: "Developer holding was not returned",
      detail: "The developer-holding rule was not applied.",
      sourceIds: [infoId],
    });
  } else if (info.developerHoldingPct > RULES.developerHoldingPct) {
    flags.push({
      level: "flag",
      title: "Developer holding is above the rule",
      detail: `CoinGecko reports ${formatPct(info.developerHoldingPct)}. The rule flags a holding above ${RULES.developerHoldingPct}%.`,
      sourceIds: [infoId],
    });
  } else {
    flags.push({
      level: "clear",
      title: "Developer holding is within the rule",
      detail: `CoinGecko reports ${formatPct(info.developerHoldingPct)}. The rule flags a holding above ${RULES.developerHoldingPct}%.`,
      sourceIds: [infoId],
    });
  }

  if (info?.gtScore != null && info.gtScore < RULES.lowGtScore) {
    flags.push({
      level: "note",
      title: "GT score is below 50",
      detail: `CoinGecko returned ${gtScore.text}. This note records the score and does not turn it into a pass or a fail.`,
      sourceIds: [infoId],
    });
  }

  if (info?.nsfw) {
    flags.push({
      level: "note",
      title: "Marked NSFW by CoinGecko",
      detail: "Token info returned is_nsfw true.",
      sourceIds: [infoId],
    });
  }

  for (const extension of mint?.extensions ?? []) {
    if (extension.level === "flag") {
      flags.push({
        level: "flag",
        title: extension.name,
        detail: extension.detail,
        sourceIds: [dossier.mintAccount.source.id],
      });
    }
  }

  const flagCount = flags.filter((flag) => flag.level === "flag").length;
  const who = symbol ?? name ?? "This token";
  const trend = dossier.trend.ok ? dossier.trend.data : null;
  const summary = `${who} on Solana. ${flagCount} rule${flagCount === 1 ? "" : "s"} tripped. ${trend ? `Trend score ${trend.score}/100 (${trend.verdict}). ` : "Trend was not scored. "}${sources.length} call${sources.length === 1 ? "" : "s"} ${sources.length === 1 ? "is" : "are"} listed in the source appendix. Figures in this note are copied or computed from those calls. A missing field stays “not returned”. This is research, not a recommendation to buy, sell, or hold.`;

  const descriptionCaveat =
    info?.description == null
      ? null
      : info.gtVerified
        ? "CoinGecko token info marks this token GT verified."
        : "Description text comes from CoinGecko token info. CoinGecko says this metadata is unvetted unless the token is GT verified.";

  const security = securityRows(dossier, cgMint, rpcMint, cgFreeze, rpcFreeze);

  return {
    generatedAt: dossier.generatedAt,
    query: dossier.query,
    mint: dossier.mint,
    name,
    symbol,
    imageUrl: info?.imageUrl ?? market?.imageUrl ?? null,
    coinId: info?.coinId ?? market?.coinId ?? null,
    description: info?.description ?? null,
    descriptionCaveat,
    summary,
    flags,
    trend,
    trendSourceId: dossier.trend.source.id,
    price,
    change24h,
    marketCap,
    fdv,
    volume24h,
    tokenReserve,
    topPoolReserve,
    topPoolName: topPool?.name ?? null,
    gtScore,
    holderCount,
    top10Share,
    developerHolding,
    historyProse: historyProse(dossier),
    candles: dossier.ohlcv.ok ? dossier.ohlcv.data : [],
    historySourceId: dossier.ohlcv.source.id,
    poolsProse: poolsProse(dossier, topPool?.name ?? null),
    pools: pools.slice(0, 8).map((pool) => ({
      address: pool.address,
      name: pool.name,
      dex: pool.dex ?? NOT_RETURNED,
      reserve: usd(pool.reserveUsd, poolId),
      volume: usd(pool.volume24hUsd, poolId),
      change: pct(pool.priceChange24h, poolId),
    })),
    holdersProse: holdersProse(dossier),
    distribution: (info?.distribution ?? []).map((item) => ({
      label: item.label,
      cited: pct(item.pct, infoId),
    })),
    holders: (dossier.holders.ok ? dossier.holders.data : []).slice(0, 15).map((holder) => ({
      rank: holder.rank == null ? NOT_RETURNED : String(holder.rank),
      address: holder.address,
      label: holder.label ?? "—",
      amount: holder.amount ?? NOT_RETURNED,
      percentage: pct(holder.percentage, holderId),
      value: usd(holder.valueUsd, holderId),
    })),
    holderChart: dossier.holdersChart.ok ? dossier.holdersChart.data : [],
    holderChartSourceId: dossier.holdersChart.source.id,
    largestProse: largestProse(dossier),
    largest: (dossier.largest.ok ? dossier.largest.data : []).map((row) => ({
      tokenAccount: row.tokenAccount,
      owner: row.owner ?? NOT_RETURNED,
      amount: row.uiAmount ?? row.amountRaw,
      share: pct(row.sharePct, largestId),
    })),
    securityProse: securityProse(dossier),
    security,
    extensions: mint?.extensions ?? [],
    comparablesProse: comparablesProse(dossier),
    comparables: comparablesOf(dossier),
    peersProse: peersProse(dossier),
    peerCategory: dossier.peers?.data?.categoryName ?? null,
    peers: peersOf(dossier),
    rules: RULE_TEXT,
    sources,
    snapshot: {
      priceUsd: price.value,
      tokenReserveUsd: tokenReserve.value,
      holderCount: holderCount.value,
      top10Share: top10Share.value,
    },
  };
}

function pushAuthorityFlag(
  flags: Flag[],
  label: string,
  coingecko: "present" | "absent" | "unknown",
  rpc: "present" | "absent" | "unknown",
  rpcAddress: string | null,
  sourceIds: string[],
) {
  if (rpc === "present") {
    flags.push({
      level: "flag",
      title: `${label} is set on the mint account`,
      detail: `The Solana mint account returns ${rpcAddress}. CoinGecko token info says ${coingecko}.`,
      sourceIds,
    });
    return;
  }
  if (coingecko === "present" && rpc === "absent") {
    flags.push({
      level: "flag",
      title: `${label} disagrees between the two sources`,
      detail: "CoinGecko token info reports it present. The Solana mint account has it unset.",
      sourceIds,
    });
    return;
  }
  if (coingecko === "absent" && rpc === "absent") {
    flags.push({
      level: "clear",
      title: `${label} is unset`,
      detail: "CoinGecko token info reports it absent, and the Solana mint account has it unset.",
      sourceIds,
    });
    return;
  }
  flags.push({
    level: "note",
    title: `${label} could not be cross-checked`,
    detail: `CoinGecko: ${coingecko}. Solana mint account: ${rpc}.`,
    sourceIds,
  });
}

function pushThresholdFlag(
  flags: Flag[],
  value: number | null,
  threshold: number,
  direction: "below",
  flagTitle: string,
  clearTitle: string,
  missingTitle: string,
  sourceId: string,
  detail: (value: number) => string,
) {
  if (value == null) {
    flags.push({
      level: "note",
      title: missingTitle,
      detail: "The rule was not applied.",
      sourceIds: [sourceId],
    });
    return;
  }
  const tripped = direction === "below" ? value < threshold : value > threshold;
  flags.push({
    level: tripped ? "flag" : "clear",
    title: tripped ? flagTitle : clearTitle,
    detail: detail(value),
    sourceIds: [sourceId],
  });
}

function poolsProse(dossier: Dossier, topName: string | null): string {
  if (!dossier.pools.ok) {
    return `Pool data was not used. ${dossier.pools.source.error ?? "The call failed."}`;
  }
  if (dossier.pools.data.length === 0) {
    return "CoinGecko returned no pools for this mint.";
  }
  const reserve = dossier.market.data?.totalReserveUsd;
  const reserveText =
    reserve == null
      ? "Token-only reserve was not returned on the token data call."
      : `Token-only reserve across pools (total_reserve_in_usd) is ${formatUsd(reserve)}. CoinGecko defines that field as the reserve of this token, not both sides of each pair.`;
  return `${dossier.pools.data.length} pool${dossier.pools.data.length === 1 ? "" : "s"} returned, shown largest 24h volume first. The largest is ${topName ?? "unnamed"}. ${reserveText} Pool rows use each pool's own reserve_in_usd, which includes both tokens.`;
}

function holdersProse(dossier: Dossier): string {
  if (!dossier.holders.ok) {
    return `Top holders were not used. ${dossier.holders.source.error ?? "The call failed."} Holder count and the top-10 share, when present, still come from token info.`;
  }
  const count = dossier.info.data?.holderCount;
  const updated = dossier.info.data?.holdersUpdatedAt;
  const countText =
    count == null
      ? "Token info did not include a holder count."
      : `Token info reports ${formatCount(count)} holders${updated ? `, last updated ${updated}` : ""}.`;
  return `${countText} The table lists up to 15 addresses from the top-holders call. Percentages are the values CoinGecko returned.`;
}

function largestProse(dossier: Dossier): string {
  if (!dossier.largest.ok) {
    return `Largest token accounts were not read. ${dossier.largest.source.error ?? "The Solana RPC call failed."}`;
  }
  if (dossier.largest.data.length === 0) {
    return "The Solana RPC returned no largest token accounts.";
  }
  return "These are token accounts from getTokenLargestAccounts, not necessarily the owning wallets. Share of supply is computed from the raw balance and the mint account's raw supply. Owner is filled only when getMultipleAccounts returned that token account.";
}

function securityProse(dossier: Dossier): string {
  const program = dossier.mintAccount.data?.program;
  if (!dossier.mintAccount.ok || !dossier.mintAccount.data) {
    return `The Solana mint account was not read. ${dossier.mintAccount.source.error ?? "The RPC call failed."} CoinGecko's authority fields are shown alone where they were returned.`;
  }
  const programText =
    program === "spl-token"
      ? "The account is owned by the SPL Token program."
      : program === "token-2022"
        ? "The account is owned by Token-2022."
        : `The account owner is ${dossier.mintAccount.data.programId}.`;
  const supply = dossier.mintAccount.data.supplyRaw;
  const decimals = dossier.mintAccount.data.decimals;
  const supplyText =
    supply && decimals != null
      ? ` Supply on the mint account is ${formatRawSupply(supply, decimals)} (raw ${supply}, ${decimals} decimals).`
      : "";
  return `${programText}${supplyText} Authority values are compared with CoinGecko token info and are not merged into a single verdict.`;
}

function securityRows(
  dossier: Dossier,
  cgMint: "present" | "absent" | "unknown",
  rpcMint: "present" | "absent" | "unknown",
  cgFreeze: "present" | "absent" | "unknown",
  rpcFreeze: "present" | "absent" | "unknown",
): SecurityRow[] {
  const infoId = dossier.info.source.id;
  const mintId = dossier.mintAccount.source.id;
  const mint = dossier.mintAccount.data;
  const info = dossier.info.data;
  const show = (kind: "present" | "absent" | "unknown", address: string | null) => {
    if (kind === "present") return address ?? "present";
    if (kind === "absent") return "unset";
    return NOT_RETURNED;
  };
  return [
    {
      check: "Mint authority",
      coingecko: show(cgMint, info?.mintAuthority ?? null),
      solana: show(rpcMint, mint?.mintAuthority ?? null),
      sourceIds: [infoId, mintId],
    },
    {
      check: "Freeze authority",
      coingecko: show(cgFreeze, info?.freezeAuthority ?? null),
      solana: show(rpcFreeze, mint?.freezeAuthority ?? null),
      sourceIds: [infoId, mintId],
    },
    {
      check: "Honeypot",
      coingecko: info?.honeypot ?? NOT_RETURNED,
      solana: "Not observable from the mint account",
      sourceIds: [infoId],
    },
    {
      check: "GT score",
      coingecko:
        info?.gtScore == null
          ? NOT_RETURNED
          : info.gtScore.toLocaleString("en-US", { maximumFractionDigits: 2 }),
      solana: "Not an onchain field",
      sourceIds: [infoId],
    },
    {
      check: "GT verified",
      coingecko:
        info?.gtVerified == null ? NOT_RETURNED : info.gtVerified ? "true" : "false",
      solana: "Not an onchain field",
      sourceIds: [infoId],
    },
  ];
}

function comparablesProse(dossier: Dossier): string {
  if (!dossier.category) {
    return "Token info did not include a GeckoTerminal category id, so same-category pools were not requested.";
  }
  if (!dossier.category.ok || !dossier.category.data) {
    return `Same-category pools were not used. ${dossier.category.source.error ?? "The call failed."}`;
  }
  const { categoryName, categoryId } = dossier.category.data;
  return `GeckoTerminal category “${categoryName}” (${categoryId}). Rows are other Solana pools in that category, excluding this mint, in the order CoinGecko returned. Up to five are shown.`;
}

function comparablesOf(dossier: Dossier): Memo["comparables"] {
  const result = dossier.category;
  if (!result?.ok || !result.data) return [];
  const sourceId = result.source.id;
  const rows = result.data.pools.filter((pool) => pool.baseTokenAddress !== dossier.mint);
  const seen = new Set<string>();
  const unique = [];
  for (const pool of rows) {
    const key = pool.baseTokenAddress ?? pool.address;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(pool);
    if (unique.length === 5) break;
  }
  return unique.map((pool) => ({
    name: pool.name,
    mint: pool.baseTokenAddress ?? NOT_RETURNED,
    price: usd(pool.priceUsd, sourceId),
    fdv: usd(pool.fdvUsd, sourceId),
    reserve: usd(pool.reserveUsd, sourceId),
    volume: usd(pool.volume24hUsd, sourceId),
    change: pct(pool.priceChange24h, sourceId),
  }));
}

function peersProse(dossier: Dossier): string {
  if (!dossier.peers) {
    return "This token has no CoinGecko coin id, so listed category peers were not requested.";
  }
  if (!dossier.peers.ok || !dossier.peers.data) {
    return `CoinGecko category peers were not used. ${dossier.peers.source.error ?? "The call failed."}`;
  }
  return `Listed peers in the CoinGecko category “${dossier.peers.data.categoryName}”, ordered by market cap. These are not filtered to Solana. This token is excluded.`;
}

function peersOf(dossier: Dossier): Memo["peers"] {
  const result = dossier.peers;
  if (!result?.ok || !result.data) return [];
  const sourceId = result.source.id;
  const coinId = dossier.info.data?.coinId ?? dossier.market.data?.coinId;
  return result.data.peers
    .filter((peer) => peer.id !== coinId)
    .slice(0, 5)
    .map((peer) => ({
      name: peer.name,
      symbol: peer.symbol,
      price: usd(peer.priceUsd, sourceId),
      marketCap: usd(peer.marketCapUsd, sourceId),
      volume: usd(peer.volume24hUsd, sourceId),
      change: pct(peer.change24h, sourceId),
    }));
}

export function toolFailure<T>(source: Source, data: T): ToolResult<T> {
  return { ok: false, data, source: { ...source, ok: false } };
}
