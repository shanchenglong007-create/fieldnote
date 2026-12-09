# Fieldnote — submission checklist (Long Tail AI Agents)

Do NOT submit from this file. Submission is done by the main agent in the
browser. This is the checklist of what goes into the form.

- Track: Long Tail AI Agents (Superteam Earn)
- Live demo: https://haru-node.duckdns.org:10448/
- Repo: https://github.com/shanchenglong007-create/fieldnote (public)
- Demo video: `demo.mp4` in this repo (150s, no audio, captions) —
  upload to YouTube as Unlisted and paste the link. The old 38s video
  https://youtu.be/q0z-YChAIIk shows the pre-optimization build (stops
  without a key); do not reuse it.
- X handle: @dnchnglng165214
- What changed vs the Dec 3 build: no-key GeckoTerminal fallback (memo
  writes without a CoinGecko Pro key; Pro-only sections marked, not
  faked), 0–100 trend score (EMA20/EMA60 + 1.2x volume), pools ranked by
  24h volume first. Wallet connect, signed read receipt, holder table,
  history, peers, Token-2022 all untouched.
- Verified: npm test 20/20, next build passes, live BONK and USDC memos
  at 79/100 CAUTION with no key (see BUILD-2026-12-09.md).
