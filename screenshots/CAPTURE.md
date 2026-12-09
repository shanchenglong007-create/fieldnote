# Fieldnote screenshots — capture notes

Captured 2026-12-09 from the live demo https://haru-node.duckdns.org:10448/
(Japan server, `fieldnote.service`, no `COINGECKO_API_KEY` set) with
puppeteer-core + Chrome 158 (`~/workspace/superteam-earn/.shot/shot-fieldnote.mjs`).
Every frame is a real page render; nothing is a mockup.

| Frame | What it shows | Verified on the page before the shot |
| --- | --- | --- |
| 01-empty.png | Desk, no memo yet; method cards include the new Trend score card | Page loaded, input present |
| 02-bonk.png | BONK memo, no key: price $0.00000195, trend 79/100 CAUTION, 90 daily candles, 9 sources, Pro-only sections marked as not returned | "Trend score" + "79/100" on the page |
| 03-usdc.png | USDC memo, no key: price $0.999, top pool SOL/USDC, trend 79/100 CAUTION | "Trend score" + "79/100" on the page |
| 04-trend.png | Trend score section close-up (BONK): each deduction with its reason, unknown capped at 79 | "Trend score" heading scrolled into view |
| 05-wallet.png | Wallet dialog (connect, optional) | Not re-shot: wallet connect needs a browser extension. Copied from `docs/screenshots/wallet.png`, a real Dec 3 capture of this same app; the wallet code is untouched by this optimization |

Notes:
- Runs 2–4 hit GeckoTerminal's per-IP rate limit on some calls. Frame 04's
  "Price history" line records "GeckoTerminal returned 429" for the daily
  OHLCV on that run; the trend score itself still rendered (79/100). The
  memo never fills in a number it did not receive.
- 02-bonk.png was taken with the full history present (90 daily candles);
  03-usdc.png likewise. Both memos show the "Fetch top holders / Fetch
  holder-count history" trace lines stating those sections need a Pro key.
- The video (`demo.mp4`) uses 1280x720 crops of the two full-page memos
  (`02-bonk-frame.png`, `03-usdc-frame.png`, cropped at y=1000): a
  1280x6475 full page would shrink to an unreadable strip at 16:9. The
  crops keep the agent trace, the flags, and the trend score. The full
  captures are the canonical ones and are what the README links.
- The public RPC rejected `getTokenLargestAccounts` (429) on these runs;
  the memo says so and keeps CoinGecko's holder table.
