import assert from "node:assert/strict";
import test from "node:test";

import { parseOhlcv, parseTokenMarket } from "../src/lib/parse.ts";
import {
  buildTrendScore,
  calcEma,
  emaTrend,
  scoreTrend,
  volumeRatio,
} from "../src/lib/trend.ts";

test("EMA is flat on a constant series and needs 61 closes for a trend", () => {
  const flat = new Array(100).fill(2);
  const trend = emaTrend(flat);
  assert.equal(trend.trend, "flat");
  assert.equal(trend.closesUsed, 100);
  assert.equal(trend.ema20, 2);
  assert.equal(trend.ema60, 2);
  const short = emaTrend(new Array(60).fill(2));
  assert.equal(short.trend, "unknown");
  assert.match(short.reason ?? "", /61/);
  const ema = calcEma([1, 2, 3], 20);
  assert.deepEqual(ema, [null, null, null]);
});

test("rising closes trend up, falling closes trend down", () => {
  const up = Array.from({ length: 100 }, (_, i) => 1 + i * 0.01);
  assert.equal(emaTrend(up).trend, "up");
  const down = Array.from({ length: 100 }, (_, i) => 2 - i * 0.01);
  assert.equal(emaTrend(down).trend, "down");
});

test("volume ratio confirms at 1.2x the 20-hour average", () => {
  const base = new Array(20).fill(10);
  assert.equal(volumeRatio([...base, 12]).confirmed, true);
  assert.equal(volumeRatio([...base, 12]).ratio, 1.2);
  assert.equal(volumeRatio([...base, 11.9]).confirmed, false);
  assert.equal(volumeRatio(new Array(20).fill(10)).ratio, null);
});

test("a confirmed honeypot caps the score at 20", () => {
  const result = scoreTrend({
    liquidityUsd: 5_000_000,
    poolAgeDays: 200,
    mintAuthority: false,
    freezeAuthority: false,
    top10Share: 0.1,
    holdersCount: 50_000,
    sellRatio: 0.4,
    volume24hUsd: 1_000_000,
    priceChange24hPct: 1,
    isHoneypot: true,
    trend: "up",
    volumeConfirmed: true,
  });
  assert.equal(result.score, 20);
  assert.match(result.verdict, /AVOID/);
});

test("unknown fields cap the score at 79 instead of counting as safe", () => {
  const result = scoreTrend({
    liquidityUsd: 5_000_000,
    poolAgeDays: 200,
    mintAuthority: false,
    freezeAuthority: false,
    top10Share: 0.1,
    holdersCount: 50_000,
    sellRatio: 0.4,
    volume24hUsd: 1_000_000,
    priceChange24hPct: 1,
    isHoneypot: null,
    trend: "up",
    volumeConfirmed: true,
  });
  assert.equal(result.score, 79);
  assert.equal(result.unknown.includes("honeypot flag"), true);
});

test("downtrend deducts 10, confirmed uptrend adds 5", () => {
  const clean = {
    liquidityUsd: 5_000_000,
    poolAgeDays: 200,
    mintAuthority: false,
    freezeAuthority: false,
    top10Share: 0.1,
    holdersCount: 50_000,
    sellRatio: 0.4,
    volume24hUsd: 1_000_000,
    priceChange24hPct: 1,
    isHoneypot: false,
  };
  assert.equal(scoreTrend({ ...clean, trend: "down", volumeConfirmed: false }).score, 90);
  assert.equal(scoreTrend({ ...clean, trend: "up", volumeConfirmed: true }).score, 100);
  assert.equal(scoreTrend({ ...clean, trend: "up", volumeConfirmed: false }).score, 100);
});

test("established tokens do not lose points for a live mint authority", () => {
  const base = {
    liquidityUsd: 5_000_000,
    poolAgeDays: 200,
    freezeAuthority: false,
    top10Share: 0.1,
    holdersCount: 50_000,
    sellRatio: 0.4,
    volume24hUsd: 1_000_000,
    priceChange24hPct: 1,
    isHoneypot: false,
    trend: "flat" as const,
    volumeConfirmed: false,
  };
  assert.equal(scoreTrend({ ...base, mintAuthority: "authority-present" }).score, 100);
  assert.equal(
    scoreTrend({ ...base, mintAuthority: "authority-present", poolAgeDays: 10 }).score,
    100 - 6 - 15,
  );
});

test("buildTrendScore combines hourly candles with the safety inputs", () => {
  const closes = Array.from({ length: 100 }, (_, i) => 1 + i * 0.001);
  const volumes = new Array(100).fill(10);
  const result = buildTrendScore(closes, volumes, {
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
  });
  assert.equal(result.trend, "up");
  assert.equal(result.closesUsed, 100);
  assert.equal(result.volumeRatio, 1);
  assert.equal(result.volumeConfirmed, false);
  assert.equal(result.score, 100);
  assert.match(result.verdict, /PASS/);
});

test("GeckoTerminal-shaped token and OHLCV payloads parse with the existing parsers", () => {
  const market = parseTokenMarket({
    data: {
      id: "solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      type: "token",
      attributes: {
        address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        name: "Bonk",
        symbol: "BONK",
        decimals: 5,
        price_usd: "0.00000188",
        fdv_usd: "145000000",
        market_cap_usd: "145000000",
        total_reserve_in_usd: "180000",
        volume_usd: { h24: "5000000" },
        coingecko_coin_id: "bonk",
      },
    },
  });
  assert.equal(market?.symbol, "BONK");
  assert.equal(market?.priceUsd, 0.00000188);
  assert.equal(market?.totalReserveUsd, 180000);

  const candles = parseOhlcv({
    data: {
      attributes: {
        ohlcv_list: [
          [1700000000, 1, 1.2, 0.8, 1, 10],
          [1700003600, 1, 2, 1, 1.5, 12],
        ],
      },
    },
  });
  assert.equal(candles?.length, 2);
  assert.equal(candles?.[1]?.c, 1.5);
});
