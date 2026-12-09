# Fieldnote demo script

About two and a half minutes. Record the live demo at
https://haru-node.duckdns.org:10448/ with no `COINGECKO_API_KEY` set.
The point of this recording is the no-key path: the memo is written from
the free GeckoTerminal API, and the Pro-only sections say so instead of
being filled in. Do not show any `.env` file or key.

The submitted `demo.mp4` is assembled from real screenshots of that live
demo (`screenshots/`, see `screenshots/CAPTURE.md`), with narration
captions. The wallet frame is a real Dec 3 capture of the same app; the
wallet code is unchanged.

## 0:00 — What it is

Show the desk. Read the line under the title: research only, no transactions, Solana mainnet.

Say: “This is Fieldnote. I give it a Solana token. It writes a due-diligence memo, and every number in the memo has to come from a CoinGecko call or from the mint account. If a source does not return a figure, the memo says ‘not returned’. It does not guess, and it cannot move funds. No API key is set — it runs on the free GeckoTerminal path.”

Point at “Data by CoinGecko API” in the header and at the Trend score method card.

## 0:25 — Run BONK, no key

Click **BONK**. The mint is `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`.

Watch the agent column. Name the calls as they finish: Solana `getAccountInfo`, GeckoTerminal token data, token info, pools, daily OHLCV, trend. Point at the two trace lines that say “This section needs a CoinGecko Pro API key” (top holders, holder-count history) — those sections are marked, not faked.

Say: “The trace is the calls. The memo is written only after they return. The sections that need a Pro key stay empty and say why.”

## 1:00 — The memo and the trend score

Scroll the note.

- Trend score. 79/100 CAUTION. Point at the deductions: liquidity −12, and the unknown honeypot flag capping the score at 79. Say: “Unknown is never treated as safe.”
- Flags. Point at one flag and the rule it cites, then at a “clear” that did not trip.
- Price and liquidity. Say that token reserve is CoinGecko’s `total_reserve_in_usd` (this token only) and pool reserve is `reserve_in_usd` (both sides). They are not the same number.
- Price history. 90 daily candles from the top pool; the memo says the history is the top pool’s OHLCV in no-key mode, not the token’s own daily series.
- Holders. Top holders are not returned without a key; the holder count and top-10 share still come from token info. The public RPC rejected `getTokenLargestAccounts`; the memo says so.
- Security. Show mint authority and freeze authority in two columns, CoinGecko and the Solana mint account.

## 1:50 — USDC, same path

Run the USDC mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`. Price $0.999, top pool SOL/USDC, trend 79/100. Say: “Pools are ranked by 24h volume first, then reserve — a junk pool once out-reserved SOL/USDC 400x, so reserve alone is not trusted.”

## 2:10 — Wallet, still no transfer

Click **Connect wallet**, connect Phantom or Solflare, and show the holding section.

Say: “This reads the associated token account. If the account does not exist, Fieldnote does not pretend the balance is zero.”

Click **Sign read receipt**. Approve the message in the wallet. Show “Signature verified. No transaction was sent.” Do not approve anything that asks to send tokens. Fieldnote will not ask.

## 2:30 — Close

Click **Download markdown**. Flash the source list at the bottom.

Say: “Same memo, same footnotes. Data by CoinGecko API. The agent researches and monitors. It does not trade.”

## Older script (Dec 3, with a key)

The original script above was written for a run with `COINGECKO_API_KEY` set and the dev server at http://127.0.0.1:38471. The 38-second video https://youtu.be/q0z-YChAIIk follows that script and shows the old behavior: without a key the desk stopped and named the missing variable. That video is outdated for the no-key flow; the new demo is `demo.mp4`.
