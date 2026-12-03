import { COINGECKO_API_ROOT } from "./constants";
import type { Source } from "./types";

export class CoinGeckoRequestError extends Error {
  source: Source;
  constructor(message: string, source: Source) {
    super(message);
    this.name = "CoinGeckoRequestError";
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

export async function cgGet(
  id: string,
  path: string,
  query?: Record<string, string | number | undefined>,
): Promise<{ body: unknown; source: Source }> {
  const key = process.env.COINGECKO_API_KEY;
  const url = new URL(`${COINGECKO_API_ROOT}${path}`);
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  const citedPath = `${url.pathname}${url.search}`;
  if (!key) {
    throw new CoinGeckoRequestError(
      "COINGECKO_API_KEY is not set.",
      sourceFor(id, citedPath, null, false, "COINGECKO_API_KEY is not set."),
    );
  }

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        accept: "application/json",
        "x-cg-pro-api-key": key,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.name : "request failed";
    console.info(`[fieldnote] coingecko GET ${citedPath} failed ${Date.now() - started}ms`);
    throw new CoinGeckoRequestError(
      "CoinGecko request failed.",
      sourceFor(id, citedPath, null, false, message === "TimeoutError" ? "Timed out." : "Request failed."),
    );
  }

  console.info(
    `[fieldnote] coingecko GET ${citedPath} ${response.status} ${Date.now() - started}ms`,
  );
  if (!response.ok) {
    const error =
      response.status === 401
        ? "CoinGecko returned 401. The API key was rejected."
        : response.status === 403
          ? "CoinGecko returned 403. This endpoint may not be included in the key's plan."
          : response.status === 429
            ? "CoinGecko returned 429. The rate limit was hit."
            : `CoinGecko returned HTTP ${response.status}.`;
    throw new CoinGeckoRequestError(error, sourceFor(id, citedPath, response.status, false, error));
  }

  try {
    const body: unknown = await response.json();
    return { body, source: sourceFor(id, citedPath, response.status, true) };
  } catch {
    throw new CoinGeckoRequestError(
      "CoinGecko returned a response that was not JSON.",
      sourceFor(id, citedPath, response.status, false, "Response was not JSON."),
    );
  }
}

let categoryList: { id: string; name: string }[] | null = null;

export async function coinCategoryId(
  name: string,
  load: () => Promise<{ id: string; name: string }[]>,
): Promise<string | null> {
  if (!categoryList) categoryList = await load();
  const match = categoryList.find((item) => item.name.toLowerCase() === name.toLowerCase());
  return match?.id ?? null;
}
