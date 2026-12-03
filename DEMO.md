# Fieldnote demo script

About three minutes. Record the browser at [http://127.0.0.1:38471](http://127.0.0.1:38471) with `COINGECKO_API_KEY` set and the dev server already running. Use a wallet extension only in the last section. Do not show the `.env` file or the key.

## 0:00 — What it is

Show the desk. Read the line under the title: research only, no transactions, Solana mainnet.

Say: “This is Fieldnote. I give it a Solana token. It writes a due-diligence memo, and every number in the memo has to come from a CoinGecko call or from the mint account. If a source does not return a figure, the memo says ‘not returned’. It does not guess, and it cannot move funds.”

Point at “Data by CoinGecko API” in the header.

## 0:25 — Run BONK

Click **BONK**. The mint is `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`.

Watch the agent column. Name the calls as they finish: Solana `getAccountInfo`, CoinGecko token data, token info, daily OHLCV, top holders, pools, category pools, category peers, largest token accounts.

Say: “The trace is the calls. The memo is written only after they return.”

## 1:05 — The memo

Scroll the note.

- Flags. Point at one flag and the rule it cites, then at a “clear” that did not trip.
- Price and liquidity. Say that token reserve is CoinGecko’s `total_reserve_in_usd` (this token only) and pool reserve is `reserve_in_usd` (both sides). They are not the same number.
- Price history. Hover a candle so the caption shows that day’s close, high, and low from the OHLCV row.
- Holders. A footnote on the top-10 share. Open the footnote so it jumps to the source row: method, path, status, time.
- Security. Show mint authority and freeze authority in two columns, CoinGecko and the Solana mint account.

## 2:05 — Comparables

Scroll to same-category pools and CoinGecko category peers.

Say: “Category pools are other Solana pools in the token’s GeckoTerminal category. The listed peers are the CoinGecko category, and the note says they are not filtered to Solana.”

## 2:25 — Wallet, still no transfer

Click **Connect wallet**, connect Phantom or Solflare, and show the holding section.

Say: “This reads the associated token account. If the account does not exist, Fieldnote does not pretend the balance is zero.”

Click **Sign read receipt**. Approve the message in the wallet. Show “Signature verified. No transaction was sent.” Leave a block explorer open if you want to show that no transaction appeared. Do not approve anything that asks to send tokens. Fieldnote will not ask.

## 2:50 — Close

Click **Download markdown**. Flash the source list at the bottom.

Say: “Same memo, same footnotes. Data by CoinGecko API. The agent researches and monitors. It does not trade.”
