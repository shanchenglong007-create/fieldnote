# Fieldnote

Fieldnote is a due-diligence agent for Solana tokens. Paste a mint address or a ticker. It reads live CoinGecko market data and the Solana mint account, then writes a short memo. Every figure in the memo is copied or computed from one of those calls. A missing field stays “not returned”.

The agent does not trade, does not build a swap, and does not submit a transaction. An optional wallet connection reads your associated token account for that mint. Signing the read receipt proves you saw the note. It does not move funds.

## Setup

Requires Node.js 22.

```bash
cp .env.example .env
```

Edit `.env` and set `COINGECKO_API_KEY` to your CoinGecko Pro key (Analyst plan or above for holder and OHLCV endpoints). The key is read only on the server and sent as the `x-cg-pro-api-key` header. It is never sent to the browser.

`.env.example` holds the placeholder. `.gitignore` excludes `.env`, `.env.*` except `.env.example`, and `secrets/`.

`SOLANA_RPC_URL` is optional. When it is unset, Fieldnote uses `https://api.mainnet-beta.solana.com`. Some public RPCs reject `getTokenLargestAccounts`. Set `SOLANA_RPC_URL` if you want that onchain holder cross-check. Do not commit a URL that contains an API key.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:38471](http://127.0.0.1:38471).

Try a mint rather than a ticker if you want one click and no disambiguation:

| Token | Mint |
| --- | --- |
| BONK | `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` |
| JUP | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` |
| WIF | `EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm` |
| Wrapped SOL | `So11111111111111111111111111111111111111112` |

A ticker such as `BONK` is resolved through CoinGecko search. If more than one Solana mint matches, the desk asks you to pick.

`npm test` checks that the memo writer leaves missing numbers as “not returned”, that price history is computed from the candles, and that the tree does not contain a CoinGecko key.

## How CoinGecko API is used

All market calls go to `https://pro-api.coingecko.com/api/v3` with the header `x-cg-pro-api-key`. The Solana network id on every onchain path is `solana`. The server records the path, status, and time of each call. Those records are the footnotes in the memo and the source appendix. Response bodies are not logged, and the key is not logged.

| Call | What the memo uses it for |
| --- | --- |
| `GET /search` and `GET /coins/{id}` | Turn a ticker into a Solana mint. Native SOL uses the wrapped SOL mint, and the note says so. |
| `GET /onchain/networks/solana/tokens/{address}` | Price, FDV, market cap, 24h volume, and token-only reserve (`total_reserve_in_usd`). |
| `GET /onchain/networks/solana/tokens/{address}/info` | Name, description, GT score, holder count and distribution, mint and freeze authority, honeypot flag, developer holding, categories. |
| `GET /onchain/networks/solana/tokens/{address}/ohlcv/day` | Up to 90 daily candles. The period return, high, and low are computed from those candles. |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Largest holder addresses and the percentages CoinGecko returns. |
| `GET /onchain/networks/solana/tokens/{address}/holders_chart` | Holder-count history. |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Pool reserve (both sides), 24h volume, and 24h price change. |
| `GET /onchain/categories/{id}/pools` | Other Solana pools in the token’s GeckoTerminal category. |
| `GET /coins/markets` | Listed peers in the token’s CoinGecko category, when the token has a coin id. These peers are not filtered to Solana, and the memo says so. |

A failed call stays in the appendix with its status. That section of the memo says the figure was not returned. It is not replaced with zero.

Data by [CoinGecko API](https://www.coingecko.com/en/api). The same line is on the desk, on the memo, and in the downloaded markdown.

## How Solana is used

Fieldnote uses Solana for the reads a due-diligence note needs, and for an optional wallet. It does not send transactions.

1. **Mint account.** `getAccountInfo` with `jsonParsed` on the mint. The memo records the program (SPL Token or Token-2022), decimals, raw supply, mint authority, freeze authority, and Token-2022 extensions such as a permanent delegate, transfer fee, or transfer hook. Those fields are shown beside CoinGecko’s authority flags. If the two sources disagree, the memo says so instead of picking one.
2. **Largest token accounts.** `getTokenLargestAccounts`, then `getMultipleAccounts` for the owners. Share of supply is computed from the raw balance and the mint’s raw supply. If the RPC rejects the method, the memo says that and keeps CoinGecko’s holder table.
3. **Wallet.** A Phantom, Solflare, or other Wallet Standard wallet can connect. Fieldnote derives the associated token address for SPL Token and Token-2022 and reads those accounts with `getMultipleAccounts`. A missing account is reported as missing, not as a balance of zero. USD value, when both numbers exist, is the balance times the CoinGecko price already in the memo.
4. **Read receipt.** The wallet may `signMessage` over a short text of the memo’s headline figures. The server checks the ed25519 signature. Nothing is submitted to the network.

## Demo

A 38-second walkthrough of the desk and a live BONK memo: https://youtu.be/q0z-YChAIIk (unlisted).

## Screenshots

The desk, before a run:

![Fieldnote desk](docs/screenshots/desk.png)

A live run against the BONK mint, with `COINGECKO_API_KEY` set. The memo is footnoted; every figure comes from a source call:

![BONK memo](docs/screenshots/memo-top.png)

Flags, liquidity, and the start of the price history:

![BONK flags and liquidity](docs/screenshots/memo-security.png)

The wallet dialog. Connecting is optional and does not approve a transfer:

![Connect a Solana wallet](docs/screenshots/wallet.png)

Without the key, the same BONK button stops and names the missing variable. It does not invent a price:

![Missing key stops the memo](docs/screenshots/missing-key.png)

The same desk on a narrow screen:

![Fieldnote on a phone-width screen](docs/screenshots/mobile.png)

## What this does not do

Fieldnote does not swap, vote, pay, or move tokens. There is no transaction builder in the app. A signature is only the read receipt, and only after you click it.

Rules for flags (thin reserve, top-10 share, live mint authority, and the rest) are printed at the bottom of every memo. They are thresholds, not a rating sold as a fact. A GT score is printed as CoinGecko returned it.
