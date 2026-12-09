import { WRAPPED_SOL_MINT } from "./constants";
import { cgGet, CoinGeckoRequestError } from "./coingecko";
import { gtSearchPools, GeckoTerminalRequestError } from "./geckoterminal";
import { parseCoinPlatform, parseSearchCoins } from "./parse";
import { isSolanaAddress, readMintAccount } from "./solana";
import type { Candidate, ResolveResult } from "./types";

export async function resolveQuery(rawQuery: string): Promise<ResolveResult> {
  const query = rawQuery.trim();
  if (!query || query.length > 120) {
    return { kind: "error", message: "Enter a Solana mint address or a ticker." };
  }
  if (isSolanaAddress(query)) return resolveMint(query);
  // No key: resolve a ticker through GeckoTerminal pool search instead
  // of CoinGecko search. A mint address never needed a key.
  if (!process.env.COINGECKO_API_KEY) return resolveTickerFallback(query);

  try {
    const search = await cgGet("search", "/search", { query });
    const coins = parseSearchCoins(search.body).slice(0, 5);
    const details = await Promise.all(
      coins.map(async (coin) => {
        const response = await cgGet(`coin-${coin.id}`, `/coins/${encodeURIComponent(coin.id)}`, {
          localization: "false",
          tickers: "false",
          market_data: "false",
          community_data: "false",
          developer_data: "false",
        });
        return { coin, platform: parseCoinPlatform(response.body) };
      }),
    );

    const candidates: Candidate[] = [];
    for (const item of details) {
      if (item.coin.id === "solana") {
        candidates.push({
          mint: item.platform?.solanaMint || WRAPPED_SOL_MINT,
          name: "Solana",
          symbol: "SOL",
          coinId: "solana",
          marketCapRank: item.coin.marketCapRank,
        });
        continue;
      }
      const mint = item.platform?.solanaMint;
      if (!mint) continue;
      candidates.push({
        mint,
        name: item.platform?.name ?? item.coin.name,
        symbol: (item.platform?.symbol ?? item.coin.symbol).toUpperCase(),
        coinId: item.coin.id,
        marketCapRank: item.coin.marketCapRank,
      });
    }

    const exact = candidates.filter((item) => item.symbol.toLowerCase() === query.toLowerCase());
    if (exact.length === 1) {
      const [chosen] = exact;
      if (!chosen) return { kind: "error", message: "No Solana token matched that ticker." };
      return {
        kind: "mint",
        query,
        mint: chosen.mint,
        name: chosen.name,
        symbol: chosen.symbol,
        note:
          chosen.coinId === "solana"
            ? "Native SOL has no mint account. Fieldnote uses the wrapped SOL mint for onchain reads."
            : `“${query}” matched ${chosen.name} in CoinGecko search.`,
        alternatives: candidates.filter((item) => item.mint !== chosen.mint),
      };
    }
    if (exact.length > 1) return { kind: "choose", query, candidates: exact };
    if (candidates.length === 1) {
      const [only] = candidates;
      if (!only) return { kind: "error", message: "No Solana token matched that ticker." };
      return {
        kind: "mint",
        query,
        mint: only.mint,
        name: only.name,
        symbol: only.symbol,
        note: `“${query}” matched one Solana listing, ${only.name}.`,
        alternatives: [],
      };
    }
    if (candidates.length > 1) return { kind: "choose", query, candidates };
    return {
      kind: "error",
      message: `CoinGecko search did not return a Solana mint for “${query}”. Paste the mint address instead.`,
    };
  } catch (error) {
    return { kind: "error", message: messageFrom(error) };
  }
}

/** Ticker resolve without a key: GeckoTerminal pool search on Solana. */
async function resolveTickerFallback(query: string): Promise<ResolveResult> {
  let hits;
  try {
    hits = await gtSearchPools(query);
  } catch (error) {
    return { kind: "error", message: messageFrom(error) };
  }
  const candidates: Candidate[] = hits.map((hit) => ({
    mint: hit.mint,
    name: hit.name,
    symbol: hit.symbol,
    coinId: null,
    marketCapRank: null,
  }));
  const exact = candidates.filter((item) => item.symbol.toLowerCase() === query.toLowerCase());
  if (exact.length === 1) {
    const [chosen] = exact;
    if (!chosen) return { kind: "error", message: "No Solana token matched that ticker." };
    return {
      kind: "mint",
      query,
      mint: chosen.mint,
      name: chosen.name,
      symbol: chosen.symbol,
      note: `“${query}” matched ${chosen.name} in GeckoTerminal search (no-key mode).`,
      alternatives: candidates.filter((item) => item.mint !== chosen.mint),
    };
  }
  if (exact.length > 1) return { kind: "choose", query, candidates: exact };
  if (candidates.length === 1) {
    const [only] = candidates;
    if (!only) return { kind: "error", message: "No Solana token matched that ticker." };
    return {
      kind: "mint",
      query,
      mint: only.mint,
      name: only.name,
      symbol: only.symbol,
      note: `“${query}” matched one Solana listing, ${only.name}, in GeckoTerminal search (no-key mode).`,
      alternatives: [],
    };
  }
  if (candidates.length > 1) return { kind: "choose", query, candidates };
  return {
    kind: "error",
    message: `GeckoTerminal search did not return a Solana pool for “${query}”. Paste the mint address instead.`,
  };
}

async function resolveMint(mint: string): Promise<ResolveResult> {
  const read = await readMintAccount("resolve-mint", mint);
  if (!read.account) {
    return { kind: "error", message: read.source.error ?? "That address is not a Solana mint." };
  }
  return {
    kind: "mint",
    query: mint,
    mint,
    name: null,
    symbol: null,
    note: null,
    alternatives: [],
  };
}

function messageFrom(error: unknown): string {
  if (error instanceof CoinGeckoRequestError) return error.message;
  if (error instanceof GeckoTerminalRequestError) return error.message;
  return "The ticker could not be resolved.";
}
