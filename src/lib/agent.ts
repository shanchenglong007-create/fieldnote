import { SOLANA_NETWORK } from "./constants";
import { cgGet, coinCategoryId, CoinGeckoRequestError } from "./coingecko";
import { formatCount, formatUsd } from "./format";
import { gtGet, GeckoTerminalRequestError } from "./geckoterminal";
import { buildTrendScore } from "./trend";
import { buildMemo } from "./memo";
import {
  parseCategoryList,
  parseCategoryPools,
  parseCoinPlatform,
  parseHolderChart,
  parseHolders,
  parseMarkets,
  parseOhlcv,
  parsePools,
  parseTokenInfo,
  parseTokenMarket,
} from "./parse";
import { isSolanaAddress, readLargestAccounts, readMintAccount } from "./solana";
import type {
  AgentEvent,
  AgentStep,
  Dossier,
  PeerResult,
  PoolView,
  Source,
  TokenInfo,
  ToolResult,
  TrendScore,
} from "./types";

const PRO_ONLY =
  "This section needs a CoinGecko Pro API key. In no-key mode it is not returned; the memo says so instead of filling it in.";

/** A section the current mode cannot fetch, reported as not returned. */
function unavailable<T>(id: string, path: string, detail: string, data: T): ToolResult<T> {
  return {
    ok: false,
    data,
    source: {
      id,
      provider: "CoinGecko",
      method: "GET",
      path,
      status: null,
      fetchedAt: new Date().toISOString(),
      ok: false,
      error: detail,
    },
  };
}

export async function runDiligence(
  input: { query: string; mint: string },
  emit: (event: AgentEvent) => void,
): Promise<void> {
  // No key is no longer a stop: without COINGECKO_API_KEY the run uses
  // GeckoTerminal (no key) for token, info, pools and OHLCV. With a key
  // it uses the Pro v3 Onchain path exactly as before.
  const useKey = Boolean(process.env.COINGECKO_API_KEY);
  const mint = input.mint.trim();
  if (!isSolanaAddress(mint)) {
    emit({ type: "error", message: "That is not a Solana address." });
    return;
  }

  const step = (next: AgentStep) => emit({ type: "step", step: next });

  step({
    id: "mint",
    title: "Read the Solana mint account",
    status: "running",
    detail: "getAccountInfo",
  });
  step({
    id: "market",
    title: "Fetch token market data",
    status: "running",
    detail: "CoinGecko token data",
  });
  step({
    id: "info",
    title: "Fetch token info and security",
    status: "running",
    detail: "CoinGecko token info",
  });
  step({
    id: "ohlcv",
    title: "Fetch daily price history",
    status: "running",
    detail: useKey ? "CoinGecko token OHLCV" : "GeckoTerminal top-pool OHLCV",
  });
  step({
    id: "holders",
    title: "Fetch top holders",
    status: "running",
    detail: useKey ? "CoinGecko top holders" : "Needs a Pro key — skipped without one",
  });
  step({
    id: "chart",
    title: "Fetch holder-count history",
    status: "running",
    detail: useKey ? "CoinGecko holders chart" : "Needs a Pro key — skipped without one",
  });
  step({
    id: "pools",
    title: "Fetch liquidity pools",
    status: "running",
    detail: "CoinGecko pools",
  });

  const tokenPath = `/onchain/networks/${SOLANA_NETWORK}/tokens/${encodeURIComponent(mint)}`;
  // In no-key mode the pools list is fetched once and shared between the
  // pools step and the daily-OHLCV loader (which needs the top pool).
  // One fewer GeckoTerminal call per run matters under its per-IP limit.
  let sharedPools: Promise<{ body: unknown; source: Source }> | null = null;
  const fetchPoolsFallback = () =>
    (sharedPools ??= gtGet(
      "s7",
      `/networks/${SOLANA_NETWORK}/tokens/${encodeURIComponent(mint)}/pools`,
      { page: 1 },
    ));
  const [mintRead, market, info, ohlcv, holders, holdersChart, pools] = await Promise.all([
    readMintAccount("s1", mint).then((result) => {
      const detail = result.account
        ? `Mint authority ${result.account.mintAuthority ?? "unset"}, freeze authority ${result.account.freezeAuthority ?? "unset"}${
            result.account.supplyRaw ? `, raw supply ${result.account.supplyRaw}` : ""
          }.`
        : (result.source.error ?? "The mint account was not read.");
      step({
        id: "mint",
        title: "Read the Solana mint account",
        status: result.account ? "done" : "error",
        detail,
        source: result.source,
      });
      return result;
    }),
    capture("s2", "Fetch token market data", "CoinGecko token data", null, () =>
      useKey
        ? cgGet("s2", tokenPath, { include: "top_pools", include_composition: "true" })
        : gtGet("s2", `/networks/${SOLANA_NETWORK}/tokens/${encodeURIComponent(mint)}`),
    parseTokenMarket).then((result) => {
      finish(step, "market", "Fetch token market data", result, () =>
        result.data?.priceUsd == null
          ? "No USD price in the response."
          : `Price ${formatUsd(result.data.priceUsd)}.`,
      );
      return result;
    }),
    capture("s3", "Fetch token info and security", "CoinGecko token info", null, () =>
      useKey
        ? cgGet("s3", `${tokenPath}/info`)
        : gtGet("s3", `/networks/${SOLANA_NETWORK}/tokens/${encodeURIComponent(mint)}/info`),
    parseTokenInfo).then((result) => {
      finish(step, "info", "Fetch token info and security", result, () => {
        const parts = [];
        if (result.data?.holderCount != null) parts.push(`${formatCount(result.data.holderCount)} holders`);
        if (result.data?.gtScore != null) parts.push(`GT score ${result.data.gtScore.toFixed(2)}`);
        return parts.length ? `${parts.join(", ")}.` : "Token info returned without a holder count.";
      });
      return result;
    }),
    capture("s4", "Fetch daily price history", "CoinGecko token OHLCV", [] as Dossier["ohlcv"]["data"], () =>
      useKey
        ? cgGet("s4", `${tokenPath}/ohlcv/day`, { aggregate: 1, limit: 90, currency: "usd" })
        : loadFallbackOhlcv(mint, fetchPoolsFallback),
    parseOhlcv).then((result) => {
      finish(step, "ohlcv", "Fetch daily price history", result, () =>
        `${result.data.length} daily candle${result.data.length === 1 ? "" : "s"}.`,
      );
      return result;
    }),
    (useKey
      ? capture("s5", "Fetch top holders", "CoinGecko top holders", [] as Dossier["holders"]["data"], () =>
          cgGet("s5", `${tokenPath}/top_holders`, { holders: 40 }),
        parseHolders)
      : Promise.resolve(
          unavailable(
            "s5",
            `${tokenPath}/top_holders`,
            PRO_ONLY,
            [] as Dossier["holders"]["data"],
          ),
        )
    ).then((result) => {
      if (!useKey) {
        step({
          id: "holders",
          title: "Fetch top holders",
          status: "skipped",
          detail: PRO_ONLY,
          source: result.source,
        });
      } else {
        finish(step, "holders", "Fetch top holders", result, () => `${result.data.length} holders returned.`);
      }
      return result;
    }),
    (useKey
      ? capture(
          "s6",
          "Fetch holder-count history",
          "CoinGecko holders chart",
          [] as Dossier["holdersChart"]["data"],
          () => cgGet("s6", `${tokenPath}/holders_chart`, { days: 30 }),
          parseHolderChart,
        )
      : Promise.resolve(
          unavailable(
            "s6",
            `${tokenPath}/holders_chart`,
            PRO_ONLY,
            [] as Dossier["holdersChart"]["data"],
          ),
        )
    ).then((result) => {
      if (!useKey) {
        step({
          id: "chart",
          title: "Fetch holder-count history",
          status: "skipped",
          detail: PRO_ONLY,
          source: result.source,
        });
      } else {
        finish(step, "chart", "Fetch holder-count history", result, () =>
          `${result.data.length} holder-count point${result.data.length === 1 ? "" : "s"}.`,
        );
      }
      return result;
    }),
    capture("s7", "Fetch liquidity pools", "CoinGecko pools", [] as Dossier["pools"]["data"], () =>
      useKey
        ? cgGet("s7", `${tokenPath}/pools`, { page: 1, include: "base_token,quote_token,dex" })
        : fetchPoolsFallback(),
    parsePools).then((result) => {
      finish(step, "pools", "Fetch liquidity pools", result, () =>
        `${result.data.length} pool${result.data.length === 1 ? "" : "s"}.`,
      );
      return result;
    }),
  ]);

  step({
    id: "largest",
    title: "Read largest token accounts",
    status: "running",
    detail: "getTokenLargestAccounts",
  });
  const largestRead = await readLargestAccounts(
    "s11",
    "s12",
    mint,
    mintRead.account?.supplyRaw ?? null,
  );
  const largestSource = largestRead.ownersSource
    ? {
        ...largestRead.source,
        path: `${largestRead.source.path}; ${largestRead.ownersSource.path}`,
        ok: largestRead.source.ok,
        error: largestRead.ownersSource.ok
          ? largestRead.source.error
          : `Balances returned. Owners were not read: ${largestRead.ownersSource.error ?? "getMultipleAccounts failed."}`,
      }
    : largestRead.source;
  step({
    id: "largest",
    title: "Read largest token accounts",
    status: largestRead.source.ok ? "done" : "error",
    detail: largestRead.source.ok
      ? `${largestRead.rows.length} token account${largestRead.rows.length === 1 ? "" : "s"}.`
      : (largestRead.source.error ?? "The RPC call failed."),
    source: largestSource,
  });

  const categoryId = info.data?.categoryIds[0] ?? null;
  const categoryName = info.data?.categories[0] ?? categoryId;
  let category: Dossier["category"] = null;
  if (!useKey) {
    step({
      id: "category",
      title: "Fetch same-category pools",
      status: "skipped",
      detail: "Same-category pools need a CoinGecko Pro API key.",
    });
  } else if (!categoryId || !categoryName) {
    step({
      id: "category",
      title: "Fetch same-category pools",
      status: "skipped",
      detail: "Token info did not include a GeckoTerminal category id.",
    });
  } else {
    step({
      id: "category",
      title: "Fetch same-category pools",
      status: "running",
      detail: categoryName,
    });
    const categoryResult = await capture(
      "s8",
      "Fetch same-category pools",
      categoryName,
      null,
      () =>
        cgGet("s8", `/onchain/categories/${encodeURIComponent(categoryId)}/pools`, {
          page: 1,
          include: "base_token,network",
          sort: "h24_volume_usd_desc",
        }),
      (body: unknown) => parseCategoryPools(body, categoryId, categoryName),
    );
    category = categoryResult;
    finish(step, "category", "Fetch same-category pools", categoryResult, () =>
      categoryResult.data
        ? `${categoryResult.data.pools.length} Solana pools in ${categoryName}.`
        : "No category pools.",
    );
  }

  const coinId = info.data?.coinId ?? market.data?.coinId ?? null;
  let peers: Dossier["peers"] = null;
  if (!useKey) {
    step({
      id: "peers",
      title: "Fetch CoinGecko category peers",
      status: "skipped",
      detail: "Category peers need a CoinGecko Pro API key.",
    });
  } else if (!coinId) {
    step({
      id: "peers",
      title: "Fetch CoinGecko category peers",
      status: "skipped",
      detail: "Token info did not include a CoinGecko coin id.",
    });
  } else {
    step({
      id: "peers",
      title: "Fetch CoinGecko category peers",
      status: "running",
      detail: coinId,
    });
    const peerResult = await loadPeers(coinId);
    peers = peerResult;
    finish(step, "peers", "Fetch CoinGecko category peers", peerResult, () =>
      peerResult.data
        ? `${peerResult.data.peers.length} peers in ${peerResult.data.categoryName}.`
        : "No listed peers.",
    );
  }

  // Trend + volume score. Hourly OHLCV comes from GeckoTerminal (no key),
  // so it runs in both modes, on the top pool by reserve.
  const topPool: PoolView | null = pools.ok
    ? [...pools.data].sort(
        (a, b) =>
          (b.volume24hUsd ?? -1) - (a.volume24hUsd ?? -1) ||
          (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1),
      )[0] ?? null
    : null;
  step({
    id: "trend",
    title: "Score trend and volume",
    status: "running",
    detail: "EMA20/EMA60, hourly OHLCV",
  });
  const trend = await loadTrend(topPool, info.data);
  finish(step, "trend", "Score trend and volume", trend, () =>
    trend.data ? `${trend.data.score}/100 — ${trend.data.verdict}` : "Trend was not scored.",
  );

  const dossier: Dossier = {
    query: input.query.trim() || mint,
    mint,
    generatedAt: new Date().toISOString(),
    market,
    info,
    ohlcv,
    holders,
    holdersChart,
    pools,
    category,
    peers,
    trend,
    mintAccount: {
      ok: mintRead.account != null,
      data: mintRead.account,
      source: mintRead.source,
    },
    largest: {
      ok: largestRead.source.ok,
      data: largestRead.rows,
      source: largestSource,
    },
  };

  if (!dossier.market.ok && !dossier.info.ok && !dossier.mintAccount.ok) {
    emit({
      type: "error",
      message:
        dossier.market.source.error ??
        "CoinGecko and the Solana mint account both failed, so there is no memo to write.",
    });
    return;
  }

  step({ id: "memo", title: "Write the memo", status: "running", detail: "Composing from the calls above." });
  const memo = buildMemo(dossier);
  step({
    id: "memo",
    title: "Write the memo",
    status: "done",
    detail: `${memo.flags.filter((flag) => flag.level === "flag").length} flag${memo.flags.filter((flag) => flag.level === "flag").length === 1 ? "" : "s"}, ${memo.sources.length} sources.`,
  });
  emit({ type: "memo", memo });
}

/**
 * No-key daily history: GeckoTerminal OHLCV is per-pool, so first pick
 * the top pool by reserve, then read its daily candles. The memo says
 * so — this is the pool's history, not the token's own daily series.
 */
async function loadFallbackOhlcv(
  mint: string,
  fetchPools: () => Promise<{ body: unknown; source: Source }>,
): Promise<{ body: unknown; source: Source }> {
  const poolsRes = await fetchPools();
  const found = parsePools(poolsRes.body) ?? [];
  const top = [...found].sort(
    (a, b) =>
      (b.volume24hUsd ?? -1) - (a.volume24hUsd ?? -1) ||
      (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1),
  )[0];
  if (!top) {
    throw new GeckoTerminalRequestError(
      "GeckoTerminal returned no pools for this mint, so no OHLCV pool could be picked.",
      {
        id: "s4",
        provider: "CoinGecko",
        method: "GET",
        path: `api.geckoterminal.com/networks/${SOLANA_NETWORK}/tokens/${mint}/pools`,
        status: poolsRes.source.status,
        fetchedAt: new Date().toISOString(),
        ok: false,
        error: "GeckoTerminal returned no pools for this mint.",
      },
    );
  }
  return gtGet("s4", `/networks/${SOLANA_NETWORK}/pools/${encodeURIComponent(top.address)}/ohlcv/day`, {
    aggregate: 1,
    limit: 90,
    currency: "usd",
  });
}

function authorityForScore(value: string | null | undefined): string | false | null {
  if (value == null) return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "unknown") return null;
  if (["no", "none", "null", "false"].includes(normalized)) return false;
  return "present";
}

/** Hourly OHLCV on the top pool → EMA20/EMA60 + volume → 0–100 score. */
async function loadTrend(
  topPool: PoolView | null,
  info: TokenInfo | null,
): Promise<ToolResult<TrendScore | null>> {
  const noPool: ToolResult<TrendScore | null> = {
    ok: false,
    data: null,
    source: {
      id: "s13",
      provider: "CoinGecko",
      method: "GET",
      path: `api.geckoterminal.com/networks/${SOLANA_NETWORK}/pools/{pool}/ohlcv/hour`,
      status: null,
      fetchedAt: new Date().toISOString(),
      ok: false,
      error: "No top pool, so no hourly OHLCV was requested.",
    },
  };
  if (!topPool) return noPool;
  try {
    const { body, source } = await gtGet(
      "s13",
      `/networks/${SOLANA_NETWORK}/pools/${encodeURIComponent(topPool.address)}/ohlcv/hour`,
      { aggregate: 1, limit: 100 },
    );
    const candles = parseOhlcv(body);
    if (!candles) {
      return {
        ok: false,
        data: null,
        source: { ...source, ok: false, error: "Unexpected response shape." },
      };
    }
    const poolAgeDays = topPool.poolCreatedAt
      ? (Date.now() - Date.parse(topPool.poolCreatedAt)) / 86_400_000
      : null;
    const sellRatio =
      topPool.buys24h != null &&
      topPool.sells24h != null &&
      topPool.buys24h + topPool.sells24h > 0
        ? topPool.sells24h / (topPool.buys24h + topPool.sells24h)
        : null;
    const top10 = info?.distribution.find((item) => item.key === "top_10")?.pct ?? null;
    const score = buildTrendScore(
      candles.map((candle) => candle.c),
      candles.map((candle) => candle.v),
      {
        liquidityUsd: topPool.reserveUsd,
        poolAgeDays,
        mintAuthority: authorityForScore(info?.mintAuthority),
        freezeAuthority: authorityForScore(info?.freezeAuthority),
        top10Share: top10 == null ? null : top10 / 100,
        holdersCount: info?.holderCount ?? null,
        sellRatio,
        volume24hUsd: topPool.volume24hUsd,
        priceChange24hPct: topPool.priceChange24h,
        isHoneypot:
          info?.honeypot === "true" ? true : info?.honeypot === "false" ? false : null,
      },
    );
    return { ok: true, data: score, source };
  } catch (error) {
    return failed("s13", "request", error, null);
  }
}

async function loadPeers(coinId: string): Promise<ToolResult<PeerResult | null>> {
  try {
    const coin = await cgGet("s9", `/coins/${encodeURIComponent(coinId)}`, {
      localization: "false",
      tickers: "false",
      market_data: "false",
      community_data: "false",
      developer_data: "false",
    });
    const platform = parseCoinPlatform(coin.body);
    const categoryName = platform?.categories[0];
    if (!categoryName) {
      return {
        ok: false,
        data: null,
        source: {
          ...coin.source,
          id: "s10",
          ok: false,
          error: "The coin record did not include a category.",
        },
      };
    }
    const id = await coinCategoryId(categoryName, async () => {
      const list = await cgGet("s9b", "/coins/categories/list");
      return parseCategoryList(list.body);
    });
    if (!id) {
      return {
        ok: false,
        data: null,
        source: {
          ...coin.source,
          id: "s10",
          ok: false,
          error: `No CoinGecko category id matched “${categoryName}”.`,
        },
      };
    }
    const markets = await cgGet("s10", "/coins/markets", {
      vs_currency: "usd",
      category: id,
      order: "market_cap_desc",
      per_page: 8,
      page: 1,
      sparkline: "false",
    });
    const peers = parseMarkets(markets.body).filter((peer) => peer.id !== coinId);
    return {
      ok: true,
      data: { categoryName, peers },
      source: markets.source,
    };
  } catch (error) {
    return failed("s10", "/coins/markets", error);
  }
}

async function capture<T>(
  id: string,
  title: string,
  detail: string,
  fallback: T,
  load: () => Promise<{ body: unknown; source: Source }>,
  parse: (body: unknown) => T | null,
): Promise<ToolResult<T>> {
  void title;
  void detail;
  try {
    const { body, source } = await load();
    const data = parse(body);
    if (data == null) {
      return {
        ok: false,
        data: fallback,
        source: { ...source, ok: false, error: "Unexpected response shape." },
      };
    }
    return { ok: true, data, source };
  } catch (error) {
    return failed(id, "request", error, fallback);
  }
}

function failed<T>(id: string, path: string, error: unknown, data?: T): ToolResult<T> {
  if (error instanceof CoinGeckoRequestError || error instanceof GeckoTerminalRequestError) {
    return { ok: false, data: (data ?? null) as T, source: error.source };
  }
  return {
    ok: false,
    data: (data ?? null) as T,
    source: {
      id,
      provider: "CoinGecko",
      method: "GET",
      path,
      status: null,
      fetchedAt: new Date().toISOString(),
      ok: false,
      error: "Request failed.",
    },
  };
}

function finish<T>(
  step: (next: AgentStep) => void,
  id: string,
  title: string,
  result: ToolResult<T>,
  detail: () => string,
) {
  step({
    id,
    title,
    status: result.ok ? "done" : "error",
    detail: result.ok ? detail() : (result.source.error ?? "The call failed."),
    source: result.source,
  });
}
