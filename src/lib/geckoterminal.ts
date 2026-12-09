import type { Source } from "./types";

export const GECKOTERMINAL_API_ROOT = "https://api.geckoterminal.com/api/v2";

/**
 * GeckoTerminal (CoinGecko's onchain/DEX data service) — no key needed.
 * Used when COINGECKO_API_KEY is not set, so a memo can still be written
 * from live data. The JSON:API shape matches the Pro v3 Onchain endpoints
 * for token / pools / info / OHLCV, so the existing parsers are reused.
 * Anything GeckoTerminal does not offer (top holders, holders chart,
 * category pools, category peers) is reported as not returned, never
 * filled in. With a key set, the Pro path in coingecko.ts is used instead.
 */
export class GeckoTerminalRequestError extends Error {
  source: Source;
  constructor(message: string, source: Source) {
    super(message);
    this.name = "GeckoTerminalRequestError";
    this.source = source;
  }
}

function sourceFor(
  id: string,
  path: string,
  status: number | null,
  ok: boolean,
  error?: string,
): Source {
  return {
    id,
    provider: "CoinGecko",
    method: "GET",
    path,
    status,
    fetchedAt: new Date().toISOString(),
    ok,
    error,
  };
}

const GT_MIN_GAP_MS = 1000; // GeckoTerminal public limit is ~30/min; space calls out.
let lastGtCallAt = 0;
let gtQueue: Promise<void> = Promise.resolve();

async function throttleGt(): Promise<void> {
  const run = gtQueue.then(async () => {
    const wait = GT_MIN_GAP_MS - (Date.now() - lastGtCallAt);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastGtCallAt = Date.now();
  });
  gtQueue = run.catch(() => {});
  await run;
}

export async function gtGet(
  id: string,
  path: string,
  query?: Record<string, string | number | undefined>,
): Promise<{ body: unknown; source: Source }> {
  const url = new URL(`${GECKOTERMINAL_API_ROOT}${path}`);
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  const citedPath = `api.geckoterminal.com${url.pathname}${url.search}`;

  // 429s are retried with a growing wait: the public GeckoTerminal
  // limit is per-IP and per-minute, and a burst of parallel calls can
  // trip it even well under 30/min. Worst case adds ~25s to a run.
  const RETRY_WAITS_MS = [5000, 20000];
  for (let attempt = 0; attempt <= RETRY_WAITS_MS.length; attempt++) {
    await throttleGt();
    const started = Date.now();
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(25_000),
      });
    } catch (error) {
      const message = error instanceof Error ? error.name : "request failed";
      console.info(`[fieldnote] geckoterminal GET ${citedPath} failed ${Date.now() - started}ms`);
      throw new GeckoTerminalRequestError(
        "GeckoTerminal request failed.",
        sourceFor(
          id,
          citedPath,
          null,
          false,
          message === "TimeoutError" ? "Timed out." : "Request failed.",
        ),
      );
    }

    console.info(
      `[fieldnote] geckoterminal GET ${citedPath} ${response.status} ${Date.now() - started}ms`,
    );
    if (response.status === 429 && attempt < RETRY_WAITS_MS.length) {
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_WAITS_MS[attempt] as number),
      );
      continue;
    }
    if (!response.ok) {
      const error =
        response.status === 429
          ? "GeckoTerminal returned 429. The rate limit was hit."
          : `GeckoTerminal returned HTTP ${response.status}.`;
      throw new GeckoTerminalRequestError(
        error,
        sourceFor(id, citedPath, response.status, false, error),
      );
    }
    try {
      const body: unknown = await response.json();
      return { body, source: sourceFor(id, citedPath, response.status, true) };
    } catch {
      throw new GeckoTerminalRequestError(
        "GeckoTerminal returned a response that was not JSON.",
        sourceFor(id, citedPath, response.status, false, "Response was not JSON."),
      );
    }
  }
  throw new GeckoTerminalRequestError(
    "GeckoTerminal rate limit persisted after retries.",
    sourceFor(id, citedPath, 429, false, "GeckoTerminal returned 429."),
  );
}

export type PoolSearchHit = {
  mint: string;
  name: string;
  symbol: string;
  poolName: string;
  dex: string | null;
};

/** Ticker search without a key: GeckoTerminal pool search on Solana. */
export async function gtSearchPools(query: string): Promise<PoolSearchHit[]> {
  const { body } = await gtGet("search", "/search/pools", {
    query,
    network: "solana",
    page: 1,
  });
  const data = (body as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const hits: PoolSearchHit[] = [];
  const seen = new Set<string>();
  for (const item of data) {
    const row = item as {
      attributes?: { name?: unknown; dex_id?: unknown };
      relationships?: {
        base_token?: { data?: { id?: unknown } };
        dex?: { data?: { id?: unknown } };
      };
    };
    const tokenId =
      typeof row.relationships?.base_token?.data?.id === "string"
        ? row.relationships.base_token.data.id
        : null;
    const mint = tokenId?.startsWith("solana_") ? tokenId.slice("solana_".length) : tokenId;
    const poolName = typeof row.attributes?.name === "string" ? row.attributes.name : "";
    if (!mint || seen.has(mint)) continue;
    seen.add(mint);
    const baseName = poolName.split(" / ")[0]?.trim() || mint;
    hits.push({
      mint,
      name: baseName,
      symbol: baseName.toUpperCase(),
      poolName,
      dex:
        typeof row.attributes?.dex_id === "string"
          ? row.attributes.dex_id
          : typeof row.relationships?.dex?.data?.id === "string"
            ? row.relationships.dex.data.id
            : null,
    });
    if (hits.length >= 8) break;
  }
  return hits;
}
