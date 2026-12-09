# Fieldnote

Fieldnote is a due-diligence agent for Solana tokens. Paste a mint address or a ticker. It reads live CoinGecko market data and the Solana mint account, then writes a short memo. Every figure in the memo is copied or computed from one of those calls. A missing field stays “not returned”.

The agent does not trade, does not build a swap, and does not submit a transaction. An optional wallet connection reads your associated token account for that mint. Signing the read receipt proves you saw the note. It does not move funds.

**No key needed to run.** Without a CoinGecko key Fieldnote uses the free GeckoTerminal path (token, info, pools, OHLCV, search) and still writes the memo, plus a 0–100 trend score. With a Pro key (Analyst plan or above) it additionally returns top holders, holder history, same-category pools, and category peers.

Live demo: https://haru-node.duckdns.org:10448/

## Setup

Requires Node.js 22.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:38471](http://127.0.0.1:38471).

A CoinGecko Pro key is optional. To use the full Pro path, copy `.env.example` to `.env` and set `COINGECKO_API_KEY` to your Pro key (Analyst plan or above for holder and OHLCV endpoints). The key is read only on the server and sent as the `x-cg-pro-api-key` header. It is never sent to the browser.

`.env.example` holds the placeholder. `.gitignore` excludes `.env`, `.env.*` except `.env.example`, and `secrets/`.

`SOLANA_RPC_URL` is optional. When it is unset, Fieldnote uses `https://api.mainnet-beta.solana.com`. Some public RPCs reject `getTokenLargestAccounts`. Set `SOLANA_RPC_URL` if you want that onchain holder cross-check. Do not commit a URL that contains an API key.

Try a mint rather than a ticker if you want one click and no disambiguation:

| Token | Mint |
| --- | --- |
| BONK | `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` |
| JUP | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` |
| WIF | `EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm` |
| Wrapped SOL | `So11111111111111111111111111111111111111112` |

A ticker such as `BONK` is resolved through CoinGecko search with a key, or through GeckoTerminal pool search without one. If more than one Solana mint matches, the desk asks you to pick.

`npm test` checks that the memo writer leaves missing numbers as “not returned”, that price history is computed from the candles, that the trend score caps unknowns at 79 and a honeypot at 20, and that the tree does not contain a CoinGecko key.

## How CoinGecko API is used

Two paths, chosen at runtime. With `COINGECKO_API_KEY` set, all market calls go to `https://pro-api.coingecko.com/api/v3` with the header `x-cg-pro-api-key`. Without a key, the same memo is built from CoinGecko's GeckoTerminal API (`https://api.geckoterminal.com/api/v2`, no key) for token, info, pools, OHLCV, and search. The Solana network id on every onchain path is `solana`. The server records the path, status, and time of each call. Those records are the footnotes in the memo and the source appendix. Response bodies are not logged, and the key is not logged.

Sections that need a Pro key — top holders, holder-count history, same-category pools, category peers — are marked as not returned in no-key mode, never filled in. In no-key mode the daily history is the top pool's daily OHLCV from GeckoTerminal, not the token's own daily series; the memo says so.

Pools are ranked by 24h volume first, then reserve: a pool can report an absurd reserve (a junk pool once out-reserved SOL/USDC 400x), while volume is much harder to fake. The top pool by volume is the one the trend and history use.

| Call | What the memo uses it for | Needs a key? |
| --- | --- | --- |
| `GET /search` and `GET /coins/{id}` | Turn a ticker into a Solana mint. Native SOL uses the wrapped SOL mint, and the note says so. | Yes; without a key, GeckoTerminal pool search is used instead |
| `GET /onchain/networks/solana/tokens/{address}` | Price, FDV, market cap, 24h volume, and token-only reserve (`total_reserve_in_usd`). | No |
| `GET /onchain/networks/solana/tokens/{address}/info` | Name, description, GT score, holder count and distribution, mint and freeze authority, honeypot flag, developer holding, categories. | No |
| `GET /onchain/networks/solana/tokens/{address}/ohlcv/day` | Up to 90 daily candles. The period return, high, and low are computed from those candles. | No (top-pool daily OHLCV via GeckoTerminal) |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Largest holder addresses and the percentages CoinGecko returns. | Yes |
| `GET /onchain/networks/solana/tokens/{address}/holders_chart` | Holder-count history. | Yes |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Pool reserve (both sides), 24h volume, and 24h price change. | No |
| `GET /onchain/categories/{id}/pools` | Other Solana pools in the token’s GeckoTerminal category. | Yes |
| `GET /coins/markets` | Listed peers in the token’s CoinGecko category, when the token has a coin id. These peers are not filtered to Solana, and the memo says so. | Yes |

A failed call stays in the appendix with its status. That section of the memo says the figure was not returned. It is not replaced with zero.

Data by [CoinGecko API](https://www.coingecko.com/en/api). The same line is on the desk, on the memo, and in the downloaded markdown.

## How Solana is used

Fieldnote uses Solana for the reads a due-diligence note needs, and for an optional wallet. It does not send transactions.

1. **Mint account.** `getAccountInfo` with `jsonParsed` on the mint. The memo records the program (SPL Token or Token-2022), decimals, raw supply, mint authority, freeze authority, and Token-2022 extensions such as a permanent delegate, transfer fee, or transfer hook. Those fields are shown beside CoinGecko’s authority flags. If the two sources disagree, the memo says so instead of picking one.
2. **Largest token accounts.** `getTokenLargestAccounts`, then `getMultipleAccounts` for the owners. Share of supply is computed from the raw balance and the mint’s raw supply. If the RPC rejects the method, the memo says that and keeps CoinGecko’s holder table.
3. **Wallet.** A Phantom, Solflare, or other Wallet Standard wallet can connect. Fieldnote derives the associated token address for SPL Token and Token-2022 and reads those accounts with `getMultipleAccounts`. A missing account is reported as missing, not as a balance of zero. USD value, when both numbers exist, is the balance times the CoinGecko price already in the memo.
4. **Read receipt.** The wallet may `signMessage` over a short text of the memo’s headline figures. The server checks the ed25519 signature. Nothing is submitted to the network.

## Trend score

Every memo carries a 0–100 trend score from the top pool's hourly OHLCV (GeckoTerminal, no key needed), using the operator's live-system rules: EMA20/EMA60 trend plus volume at least 1.2x the 20-hour average.

- Start at 100, deduct with a reason for each check: thin liquidity, young pool, live mint/freeze authority on a non-established token, top-10 concentration, few holders, sell pressure, near-dead pool, downtrend.
- Uptrend confirmed by volume adds 5.
- Unknown never counts as safe: any unknown field caps the score at 79. A confirmed honeypot caps it at 20.
- The trend is the top pool's price series, not necessarily the token's own USD price (for USDC the top pool is SOL/USDC, so the trend is SOL's price). The memo says so.

## Demo

A 38-second walkthrough of the original desk and a live BONK memo (with a key): https://youtu.be/q0z-YChAIIk (unlisted). That video is outdated for the no-key flow — see `demo.mp4` / DEMO.md for the new recording, which shows a memo written without any key.

## Screenshots

Captured 2026-12-09 from the live demo https://haru-node.duckdns.org:10448/ with no key set (see `screenshots/CAPTURE.md`). The wallet frame is a real Dec 3 capture of the same app; the wallet code is unchanged.

![Fieldnote desk, no memo yet](screenshots/01-empty.png)

BONK memo without a key, trend score 79/100:

![BONK memo, no key](screenshots/02-bonk.png)

USDC memo without a key, top pool SOL/USDC:

![USDC memo, no key](screenshots/03-usdc.png)

Trend score section:

![Trend score](screenshots/04-trend.png)

The wallet dialog. Connecting is optional and does not approve a transfer:

![Connect a Solana wallet](screenshots/05-wallet.png)

Older captures from the Dec 3 build (with a key) remain in `docs/screenshots/` for reference.

## What this does not do

Fieldnote does not swap, vote, pay, or move tokens. There is no transaction builder in the app. A signature is only the read receipt, and only after you click it.

Rules for flags (thin reserve, top-10 share, live mint authority, and the rest) are printed at the bottom of every memo. They are thresholds, not a rating sold as a fact. A GT score is printed as CoinGecko returned it.
