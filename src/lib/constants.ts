export const COINGECKO_API_ROOT = "https://pro-api.coingecko.com/api/v3";
export const SOLANA_NETWORK = "solana";
export const DEFAULT_SOLANA_RPC = "https://api.mainnet-beta.solana.com";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

/** SPL mint used for native SOL. Native SOL itself has no mint account. */
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";

export const RULES = {
  top10SharePct: 50,
  thinTokenReserveUsd: 25_000,
  thinPoolReserveUsd: 10_000,
  developerHoldingPct: 10,
  lowGtScore: 50,
} as const;

export const RULE_TEXT = [
  `Flag when the top-10 holder share reported by CoinGecko is above ${RULES.top10SharePct}%.`,
  `Flag when CoinGecko's token reserve (total_reserve_in_usd, this token only, not both sides of a pool) is below $${RULES.thinTokenReserveUsd.toLocaleString("en-US")}.`,
  `Flag when the top pool's reserve_in_usd (both tokens in the pair) is below $${RULES.thinPoolReserveUsd.toLocaleString("en-US")}.`,
  "Flag when the Solana mint account still has a mint authority or a freeze authority, or when that account disagrees with CoinGecko token info.",
  "Flag a Token-2022 permanent delegate, a transfer fee above 0 basis points, a non-transferable mint, a frozen default account state, or a transfer-hook program.",
  `Flag when CoinGecko reports is_honeypot true, or a developer holding above ${RULES.developerHoldingPct}%.`,
  `A GT score below ${RULES.lowGtScore} is noted with the number CoinGecko returned. The score is not treated as a pass or a fail on its own.`,
  "A field a source did not return is written as “not returned”. It is never filled with zero.",
  "Trend score starts at 100: EMA20 above EMA60 with volume at least 1.2x the 20-hour average adds 5; a downtrend deducts 10; a confirmed honeypot caps the score at 20.",
  "A field a source did not return caps the trend score at 79. Unknown is not treated as safe.",
];
