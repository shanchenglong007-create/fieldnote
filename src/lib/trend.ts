/**
 * Trend + volume scoring, ported from the sibling Sentry Agent
 * (long-tail-ai-agents-sentry-agent/lib/sentry.js) into TypeScript.
 * Rules are the operator's own live-system rules: EMA20/EMA60 trend
 * filter on hourly closes + volume at least 1.2x the 20-hour average.
 * Pure and deterministic: no network, no fabricated data. Unknown
 * fields cap the score instead of counting as safe. A confirmed
 * honeypot caps the score at 20 — no trend can rescue it.
 */

export type TrendName = "up" | "down" | "flat" | "unknown";

export type TrendReason = {
  label: string;
  delta: number;
  detail: string;
};

/** EMA seeded with the SMA of the first `period` values. */
export function calcEma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  out[period - 1] = sum / period;
  for (let i = period; i < values.length; i++) {
    out[i] = values[i] * k + (out[i - 1] as number) * (1 - k);
  }
  return out;
}

/** Trend from hourly closes: EMA20 vs EMA60. Needs >= 61 closes. */
export function emaTrend(closes: number[]): {
  trend: TrendName;
  ema20: number | null;
  ema60: number | null;
  closesUsed: number;
  strengthening: boolean | null;
  reason: string | null;
} {
  const clean = (closes || []).filter((v) => Number.isFinite(v));
  if (clean.length < 61) {
    return {
      trend: "unknown",
      ema20: null,
      ema60: null,
      closesUsed: clean.length,
      strengthening: null,
      reason: `Only ${clean.length} hourly closes — need 61 for EMA60.`,
    };
  }
  const e20 = calcEma(clean, 20);
  const e60 = calcEma(clean, 60);
  const last20 = e20[e20.length - 1] as number;
  const last60 = e60[e60.length - 1] as number;
  const prev20 = e20[e20.length - 2] as number;
  const prev60 = e60[e60.length - 2] as number;
  const trend: TrendName = last20 > last60 ? "up" : last20 < last60 ? "down" : "flat";
  const strengthening =
    trend === "up"
      ? last20 - last60 > prev20 - prev60
      : trend === "down"
        ? last60 - last20 > prev60 - prev20
        : null;
  return { trend, ema20: last20, ema60: last60, closesUsed: clean.length, strengthening, reason: null };
}

/** Latest hourly volume vs the mean of the prior 20 hourly volumes. */
export function volumeRatio(volumes: number[]): {
  ratio: number | null;
  confirmed: boolean | null;
  reason: string | null;
} {
  const clean = (volumes || []).filter((v) => Number.isFinite(v) && v >= 0);
  if (clean.length < 21) {
    return {
      ratio: null,
      confirmed: null,
      reason: `Only ${clean.length} hourly volumes — need 21 for a 20-period average.`,
    };
  }
  const last = clean[clean.length - 1] as number;
  const prior = clean.slice(-21, -1);
  const avg = prior.reduce((s, v) => s + v, 0) / prior.length;
  if (!(avg > 0)) {
    return { ratio: null, confirmed: null, reason: "Prior 20h average volume is zero — ratio undefined." };
  }
  const ratio = last / avg;
  return { ratio, confirmed: ratio >= 1.2, reason: null };
}

export function isEstablished({
  poolAgeDays,
  liquidityUsd,
  holdersCount,
}: {
  poolAgeDays: number | null;
  liquidityUsd: number | null;
  holdersCount: number | null;
}): boolean {
  return (
    poolAgeDays != null &&
    Number.isFinite(poolAgeDays) &&
    poolAgeDays >= 90 &&
    liquidityUsd != null &&
    Number.isFinite(liquidityUsd) &&
    liquidityUsd >= 1_000_000 &&
    holdersCount != null &&
    Number.isFinite(holdersCount) &&
    holdersCount >= 10_000
  );
}

export type TrendScoreInput = {
  liquidityUsd?: number | null;
  poolAgeDays?: number | null;
  /** null = unknown, false = revoked/absent, string = present */
  mintAuthority?: string | false | null;
  freezeAuthority?: string | false | null;
  /** 0..1 fraction */
  top10Share?: number | null;
  holdersCount?: number | null;
  /** 0..1 fraction of 24h pool txs that are sells */
  sellRatio?: number | null;
  volume24hUsd?: number | null;
  priceChange24hPct?: number | null;
  isHoneypot?: boolean | null;
  trend?: TrendName;
  volumeConfirmed?: boolean | null;
};

export type TrendScore = {
  score: number;
  verdict: string;
  reasons: TrendReason[];
  unknown: string[];
  incomplete: boolean;
  established: boolean;
  trend: TrendName;
  ema20: number | null;
  ema60: number | null;
  closesUsed: number;
  volumeRatio: number | null;
  volumeConfirmed: boolean | null;
};

/** Score a token 0–100. Start at 100, deduct with reasons. */
export function scoreTrend(input: TrendScoreInput = {}): Omit<
  TrendScore,
  "trend" | "ema20" | "ema60" | "closesUsed" | "volumeRatio" | "volumeConfirmed"
> {
  const {
    liquidityUsd = null,
    poolAgeDays = null,
    mintAuthority = null,
    freezeAuthority = null,
    top10Share = null,
    holdersCount = null,
    sellRatio = null,
    volume24hUsd = null,
    priceChange24hPct = null,
    isHoneypot = null,
    trend = "unknown",
    volumeConfirmed = null,
  } = input;
  const reasons: TrendReason[] = [];
  const unknown: string[] = [];
  let score = 100;
  const established = isEstablished({ poolAgeDays, liquidityUsd, holdersCount });

  if (isHoneypot === true) {
    score = Math.min(score, 20);
    reasons.push({
      label: "Honeypot flag",
      delta: -80,
      detail: "CoinGecko Token Info flags this token as a honeypot. Score capped at 20.",
    });
  } else if (isHoneypot !== false) {
    unknown.push("honeypot flag");
  }

  if (liquidityUsd == null) {
    unknown.push("liquidity");
  } else if (liquidityUsd < 50_000) {
    score -= 25;
    reasons.push({
      label: "Liquidity",
      delta: -25,
      detail: `Top-pool liquidity $${Math.round(liquidityUsd).toLocaleString()} — under $50k, exits are thin.`,
    });
  } else if (liquidityUsd < 250_000) {
    score -= 12;
    reasons.push({
      label: "Liquidity",
      delta: -12,
      detail: `Top-pool liquidity $${Math.round(liquidityUsd).toLocaleString()} — under $250k.`,
    });
  } else {
    reasons.push({
      label: "Liquidity",
      delta: 0,
      detail: `Top-pool liquidity $${Math.round(liquidityUsd).toLocaleString()}.`,
    });
  }

  if (poolAgeDays == null) {
    unknown.push("pool age");
  } else if (poolAgeDays < 7) {
    score -= 15;
    reasons.push({
      label: "Pool age",
      delta: -15,
      detail: `Pool is ${poolAgeDays.toFixed(1)} days old — under 7 days.`,
    });
  } else if (poolAgeDays < 30) {
    score -= 6;
    reasons.push({
      label: "Pool age",
      delta: -6,
      detail: `Pool is ${poolAgeDays.toFixed(1)} days old — under 30 days.`,
    });
  } else {
    reasons.push({
      label: "Pool age",
      delta: 0,
      detail: `Pool is ${poolAgeDays.toFixed(1)} days old.`,
    });
  }

  for (const [field, label] of [
    [mintAuthority, "Mint authority"],
    [freezeAuthority, "Freeze authority"],
  ] as const) {
    if (field == null) {
      unknown.push(label.toLowerCase());
    } else if (field !== false) {
      if (established) {
        reasons.push({
          label,
          delta: 0,
          detail: `${label} still exists, but this is an established token (age ≥ 90d, liquidity ≥ $1M, holders ≥ 10k) — treated as issuer-managed, no deduction.`,
        });
      } else {
        score -= 15;
        reasons.push({
          label,
          delta: -15,
          detail: `${label} still exists on a token that is not established — the creator can mint/freeze into a pool holders cannot exit.`,
        });
      }
    } else {
      reasons.push({ label, delta: 0, detail: `${label} revoked/absent.` });
    }
  }

  if (top10Share == null) {
    unknown.push("holder concentration");
  } else if (top10Share > 0.7) {
    score -= 20;
    reasons.push({
      label: "Holder concentration",
      delta: -20,
      detail: `Top 10 holders own ${(top10Share * 100).toFixed(1)}% — over 70%.`,
    });
  } else if (top10Share > 0.5) {
    score -= 10;
    reasons.push({
      label: "Holder concentration",
      delta: -10,
      detail: `Top 10 holders own ${(top10Share * 100).toFixed(1)}% — over 50%.`,
    });
  } else {
    reasons.push({
      label: "Holder concentration",
      delta: 0,
      detail: `Top 10 holders own ${(top10Share * 100).toFixed(1)}%.`,
    });
  }

  if (holdersCount == null) {
    unknown.push("holder count");
  } else if (holdersCount < 100) {
    score -= 10;
    reasons.push({
      label: "Holders",
      delta: -10,
      detail: `Only ${Math.round(holdersCount).toLocaleString()} holders.`,
    });
  } else {
    reasons.push({
      label: "Holders",
      delta: 0,
      detail: `${Math.round(holdersCount).toLocaleString()} holders reported.`,
    });
  }

  if (sellRatio == null) {
    unknown.push("sell pressure");
  } else if (sellRatio > 0.7) {
    score -= 10;
    reasons.push({
      label: "Sell pressure",
      delta: -10,
      detail: `${(sellRatio * 100).toFixed(0)}% of 24h pool transactions are sells.`,
    });
  } else if (sellRatio > 0.6) {
    score -= 5;
    reasons.push({
      label: "Sell pressure",
      delta: -5,
      detail: `${(sellRatio * 100).toFixed(0)}% of 24h pool transactions are sells.`,
    });
  } else {
    reasons.push({
      label: "Sell pressure",
      delta: 0,
      detail: `${(sellRatio * 100).toFixed(0)}% of 24h pool transactions are sells.`,
    });
  }

  if (volume24hUsd != null && liquidityUsd != null && liquidityUsd > 0) {
    if (volume24hUsd < liquidityUsd * 0.001) {
      score -= 10;
      reasons.push({
        label: "Pool activity",
        delta: -10,
        detail: `24h volume $${Math.round(volume24hUsd).toLocaleString()} is under 0.1% of liquidity — near-dead pool.`,
      });
    }
  } else if (volume24hUsd == null) {
    unknown.push("24h volume");
  }

  if (trend === "up") {
    if (volumeConfirmed === true) {
      score += 5;
      reasons.push({
        label: "Trend",
        delta: 5,
        detail: "EMA20 above EMA60 (uptrend) with volume ≥ 1.2x the 20h average — trend confirmed by volume.",
      });
    } else if (volumeConfirmed === false) {
      reasons.push({
        label: "Trend",
        delta: 0,
        detail: "EMA20 above EMA60 (uptrend) but volume is under 1.2x the 20h average — trend not confirmed by volume, no bonus.",
      });
    } else {
      unknown.push("volume confirmation");
      reasons.push({
        label: "Trend",
        delta: 0,
        detail: "EMA20 above EMA60 (uptrend); volume confirmation unknown.",
      });
    }
  } else if (trend === "down") {
    score -= 10;
    reasons.push({
      label: "Trend",
      delta: -10,
      detail: "EMA20 below EMA60 (downtrend) on hourly closes — the live-system trend filter would not take a long here.",
    });
  } else if (trend === "flat") {
    reasons.push({ label: "Trend", delta: 0, detail: "EMA20 equals EMA60 — no trend." });
  } else {
    unknown.push("trend (EMA20/EMA60)");
  }

  if (priceChange24hPct != null && Math.abs(priceChange24hPct) >= 50) {
    reasons.push({
      label: "24h move",
      delta: 0,
      detail: `24h price change ${priceChange24hPct.toFixed(1)}% — extreme move, treat the trend as fragile.`,
    });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const incomplete = unknown.length > 0;
  if (incomplete && score > 79) score = 79;
  if (isHoneypot === true) score = Math.min(score, 20);
  const verdict =
    score >= 80
      ? "PASS — low risk on the checks that ran"
      : score >= 60
        ? "CAUTION — usable, but mind the deductions"
        : score >= 40
          ? "HIGH RISK — do not size up"
          : "AVOID — fails core safety checks";
  return { score, verdict, reasons, unknown, incomplete, established };
}

/** Full trend result from hourly candles plus the memo's safety inputs. */
export function buildTrendScore(
  closes: number[],
  volumes: number[],
  input: Omit<TrendScoreInput, "trend" | "volumeConfirmed">,
): TrendScore {
  const trend = emaTrend(closes);
  const vol = volumeRatio(volumes);
  const scored = scoreTrend({ ...input, trend: trend.trend, volumeConfirmed: vol.confirmed });
  return {
    ...scored,
    trend: trend.trend,
    ema20: trend.ema20,
    ema60: trend.ema60,
    closesUsed: trend.closesUsed,
    volumeRatio: vol.ratio,
    volumeConfirmed: vol.confirmed,
  };
}
