import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { RULES } from "../src/lib/constants.ts";
import { diffSnapshots } from "../src/lib/delta.ts";
import { formatUsd, sharePercent } from "../src/lib/format.ts";
import { buildMemo } from "../src/lib/memo.ts";
import { parseMintAccount } from "../src/lib/parse.ts";
import { buildReceiptMessage } from "../src/lib/receipt.ts";
import { buildTrendScore } from "../src/lib/trend.ts";
import type { Dossier, Source, ToolResult } from "../src/lib/types.ts";

const root = join(import.meta.dirname, "..");

function source(id: string, path: string, ok = true, error?: string): Source {
  return {
    id,
    provider: path.startsWith("rpc") ? "Solana RPC" : "CoinGecko",
    method: path.startsWith("rpc") ? path.slice(4) : "GET",
    path,
    status: ok ? 200 : 404,
    fetchedAt: "2026-12-03T00:00:00.000Z",
    ok,
    error,
  };
}

function tool<T>(id: string, path: string, data: T, ok = true, error?: string): ToolResult<T> {
  return { ok, data, source: source(id, path, ok, error) };
}

function dossier(overrides: Partial<Dossier> = {}): Dossier {
  return {
    query: "TEST",
    mint: "Mint111111111111111111111111111111111111111",
    generatedAt: "2026-12-03T00:00:00.000Z",
    market: tool("s2", "/onchain/networks/solana/tokens/mint", {
      address: "Mint111111111111111111111111111111111111111",
      name: "Test",
      symbol: "TEST",
      decimals: 6,
      imageUrl: null,
      coinId: null,
      priceUsd: 1.25,
      fdvUsd: 100,
      marketCapUsd: 80,
      totalReserveUsd: 100_000,
      volume24hUsd: 50,
    }),
    info: tool("s3", "/onchain/networks/solana/tokens/mint/info", {
      name: "Test",
      symbol: "TEST",
      imageUrl: null,
      coinId: null,
      description: null,
      gtScore: 70,
      gtVerified: false,
      categories: [],
      categoryIds: [],
      holderCount: 1000,
      distribution: [{ key: "top_10", label: "Top 10", pct: 20 }],
      holdersUpdatedAt: null,
      mintAuthority: "no",
      freezeAuthority: "no",
      honeypot: "unknown",
      nsfw: false,
      developerAddress: null,
      developerHoldingPct: null,
      launchpadCompleted: null,
      launchpadGraduationPct: null,
    }),
    ohlcv: tool("s4", "/ohlcv/day", [
      { t: 1_700_000_000, o: 1, h: 1.2, l: 0.8, c: 1, v: 10 },
      { t: 1_700_086_400, o: 1, h: 2, l: 1, c: 1.5, v: 12 },
    ]),
    holders: tool("s5", "/top_holders", []),
    holdersChart: tool("s6", "/holders_chart", []),
    pools: tool("s7", "/pools", [
      {
        address: "pool",
        name: "TEST / SOL",
        dex: "orca",
        network: "solana",
        baseTokenAddress: "Mint111111111111111111111111111111111111111",
        reserveUsd: 40_000,
        volume24hUsd: 10,
        priceChange24h: -2.5,
        priceUsd: 1.25,
        fdvUsd: 100,
      },
    ]),
    category: null,
    peers: null,
    trend: tool("s13", "/ohlcv/hour", null),
    mintAccount: tool("s1", "rpc getAccountInfo", {
      program: "spl-token",
      programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      decimals: 6,
      supplyRaw: "1000000",
      mintAuthority: null,
      freezeAuthority: null,
      extensions: [],
    }),
    largest: tool("s11", "rpc getTokenLargestAccounts", []),
    ...overrides,
  };
}

test("a missing price is not returned and is not written as zero", () => {
  const memo = buildMemo(
    dossier({
      market: tool("s2", "/token", {
        address: "m",
        name: "Test",
        symbol: "TEST",
        decimals: 6,
        imageUrl: null,
        coinId: null,
        priceUsd: null,
        fdvUsd: null,
        marketCapUsd: null,
        totalReserveUsd: null,
        volume24hUsd: null,
      }),
    }),
  );
  assert.equal(memo.price.text, "not returned");
  assert.equal(memo.price.value, null);
  assert.equal(memo.tokenReserve.text, "not returned");
  assert.doesNotMatch(memo.summary, /\$0/);
  assert.equal(
    memo.flags.some((flag) => flag.title === "Token reserve was not returned"),
    true,
  );
  assert.equal(
    memo.flags.some((flag) => flag.title === "Token reserve is thin"),
    false,
  );
});

test("price history uses the candle closes and skips a return when there are too few", () => {
  const memo = buildMemo(dossier());
  assert.match(memo.historyProse, /\+50\.00%/);
  assert.match(memo.historyProse, /\$1\.50/);
  const empty = buildMemo(dossier({ ohlcv: tool("s4", "/ohlcv/day", []) }));
  assert.match(empty.historyProse, /not calculated/);
  assert.doesNotMatch(empty.historyProse, /%/);
});

test("mint authority disagreement and concentration rules use only returned values", () => {
  const disagree = buildMemo(
    dossier({
      mintAccount: tool("s1", "rpc getAccountInfo", {
        program: "spl-token",
        programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
        decimals: 6,
        supplyRaw: "100",
        mintAuthority: "Auth111111111111111111111111111111111111111",
        freezeAuthority: null,
        extensions: [],
      }),
    }),
  );
  assert.equal(
    disagree.flags.some((flag) => flag.title === "Mint authority is set on the mint account"),
    true,
  );

  const concentrated = buildMemo(
    dossier({
      info: tool("s3", "/info", {
        ...dossier().info.data!,
        distribution: [{ key: "top_10", label: "Top 10", pct: RULES.top10SharePct + 1 }],
      }),
    }),
  );
  assert.equal(
    concentrated.flags.some((flag) => flag.level === "flag" && flag.title.includes("Top 10")),
    true,
  );
});

test("thin pool reserve flags the returned reserve and not a guessed one", () => {
  const memo = buildMemo(
    dossier({
      pools: tool("s7", "/pools", [
        {
          address: "pool",
          name: "TEST / SOL",
          dex: null,
          network: "solana",
          baseTokenAddress: null,
          reserveUsd: 100,
          volume24hUsd: null,
          priceChange24h: null,
          priceUsd: null,
          fdvUsd: null,
        },
      ]),
    }),
  );
  assert.equal(
    memo.flags.some((flag) => flag.title === "Top pool reserve is thin"),
    true,
  );
  assert.equal(memo.topPoolReserve.text, formatUsd(100));
});

test("share of supply is computed from raw integers", () => {
  assert.equal(sharePercent("2500", "10000"), 25);
  assert.equal(sharePercent("8799426389387649385", "8799426389387649385"), 100);
  assert.equal(sharePercent("1", "0"), null);
});

test("a parsed SPL mint keeps null authorities as unset", () => {
  const account = parseMintAccount({
    owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    data: {
      parsed: {
        type: "mint",
        info: {
          decimals: 5,
          freezeAuthority: null,
          isInitialized: true,
          mintAuthority: null,
          supply: "8799426389387649385",
        },
      },
    },
  });
  assert.equal(account?.program, "spl-token");
  assert.equal(account?.mintAuthority, null);
  assert.equal(account?.freezeAuthority, null);
});

test("token-2022 permanent delegate is a flag and a zero transfer fee is a note", () => {
  const account = parseMintAccount({
    owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    data: {
      parsed: {
        type: "mint",
        info: {
          decimals: 6,
          freezeAuthority: null,
          mintAuthority: null,
          supply: "10",
          extensions: [
            { extension: "permanentDelegate", state: { delegate: "Del111" } },
            {
              extension: "transferFeeConfig",
              state: { newerTransferFee: { transferFeeBasisPoints: 0 } },
            },
          ],
        },
      },
    },
  });
  assert.equal(account?.extensions.find((item) => item.name === "Permanent delegate")?.level, "flag");
  assert.equal(account?.extensions.find((item) => item.name === "Transfer fee")?.level, "note");
});

test("deltas are omitted when either snapshot is missing the number", () => {
  const deltas = diffSnapshots(
    {
      generatedAt: "a",
      priceUsd: 1,
      tokenReserveUsd: null,
      holderCount: 10,
      top10Share: null,
    },
    {
      generatedAt: "b",
      priceUsd: 2,
      tokenReserveUsd: 5,
      holderCount: null,
      top10Share: 1,
    },
  );
  assert.deepEqual(
    deltas.map((item) => item.label),
    ["Price"],
  );
  assert.equal(deltas[0]?.change, 1);
});

test("the read receipt names the mint and does not invent a price", () => {
  const memo = buildMemo(
    dossier({
      market: tool("s2", "/token", {
        address: "m",
        name: null,
        symbol: null,
        decimals: null,
        imageUrl: null,
        coinId: null,
        priceUsd: null,
        fdvUsd: null,
        marketCapUsd: null,
        totalReserveUsd: null,
        volume24hUsd: null,
      }),
    }),
  );
  const message = buildReceiptMessage(memo);
  assert.match(message, new RegExp(memo.mint));
  assert.match(message, /price: not returned/);
  assert.match(message, /does not move tokens/);
  assert.doesNotMatch(message, /undefined/);
});

test("the memo carries the trend score when the dossier has one", () => {
  const trend = buildTrendScore(
    Array.from({ length: 100 }, (_, i) => 1 + i * 0.001),
    new Array(100).fill(10),
    {
      liquidityUsd: 2_000_000,
      poolAgeDays: 120,
      mintAuthority: false,
      freezeAuthority: false,
      top10Share: 0.2,
      holdersCount: 20_000,
      sellRatio: 0.4,
      volume24hUsd: 500_000,
      priceChange24hPct: 2,
      isHoneypot: false,
    },
  );
  const memo = buildMemo(dossier({ trend: tool("s13", "/ohlcv/hour", trend) }));
  assert.equal(memo.trend?.score, 100);
  assert.match(memo.trend?.verdict ?? "", /PASS/);
  assert.match(memo.summary, /Trend score 100\/100/);
  assert.equal(memo.trendSourceId, "s13");
});

test("the repo does not contain a CoinGecko key and the client calls the Pro API", () => {
  const files = walk(join(root, "src")).concat([
    join(root, "README.md"),
    join(root, "DEMO.md"),
    join(root, ".env.example"),
  ]);
  const coingecko = readFileSync(join(root, "src/lib/coingecko.ts"), "utf8");
  const constants = readFileSync(join(root, "src/lib/constants.ts"), "utf8");
  assert.match(constants, /https:\/\/pro-api\.coingecko\.com\/api\/v3/);
  assert.match(coingecko, /x-cg-pro-api-key/);
  assert.match(coingecko, /COINGECKO_API_KEY/);
  assert.match(coingecko, /COINGECKO_API_ROOT/);
  for (const file of files) {
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /CG-[A-Za-z0-9]{8,}/, file);
  }
});

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const info = statSync(path);
    if (info.isDirectory()) files.push(...walk(path));
    else if (/\.(ts|tsx|md|css|json)$/.test(entry)) files.push(path);
  }
  return files;
}
