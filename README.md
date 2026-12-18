# TRIPLE PEAKS 三峰紙牌

[![make.fun](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/c/best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/cassim1030/triple-peaks/rank.svg)](https://make.fun/c/best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/cassim1030/triple-peaks/reward.svg)](https://make.fun/c/best-card-game-20261218-0000)

**Every deal is proven winnable before you touch a card.** A TriPeaks
solitaire where a DFS solver verifies each shuffle has a full clear
path — so when you lose, it's on you. 😏

Three peaks of face-down cards sit on a shared base. Tap a face-up
card exactly **one rank higher or lower** than the waste card (K
wraps to A), chain plays for combo points, and clear all 28 cards
before the 23-card stock runs out.

## How to play

- **Tap a highlighted card** (±1 from the waste pile) — it flies onto
  the pile and may flip the cards it was covering
- **Chain** consecutive plays: combo ×2, ×3, ×4… each card scores
  10 × combo; drawing from the stock resets the chain
- **Clear all three peaks** for a stock + speed bonus and up to ★★★
- **Undo** freely, **hint** for −5 points, **share score** copies a
  challenge line with the deal seed — same seed, same deal, so a
  friend plays the exact cards you did
- Full interface in **English / 中文**, synthesized sound effects,
  best score saved locally (sandbox-safe: storage failures never
  break the game)
- Keyboard: `Space` draw, `U` undo, `H` hint

## Solver-verified deals

Rules are pure data + functions in `game/src/logic.js`, shared by the
browser game and the headless validator. Deal generation shuffles
from a seeded RNG and runs a memoized DFS (state: removed-card mask,
stock index, waste card) that prefers moves uncovering new cards;
only shuffles with a proven clear path are dealt.

- `node tools/validate.mjs` — layout/cover-graph sanity, K–A wrap,
  and **1,000 seeded deals** each replayed move-by-move through the
  rules to a full clear. **All PASS** (report:
  `tools/validate-report.txt`): ~1.12 shuffles per accepted deal,
  ~16 ms per deal, solutions draw ~19.5 of 23 stock cards on
  average — winnable, but not by mindless tapping.
- Screenshots in `screenshots/` are real headless-Chromium renders
  (title / mid-game / cleared), driven by deterministic `?shot=`
  modes that replay the solver's own solution.

## Run it

```sh
node serve.ts          # play at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build dossier
```

Plain static files, no dependencies, no network requests, works
offline from `game/index.html`. Card art is pure CSS; sound is
synthesized with WebAudio. `vendor/makefun-game.ts` is the kit's
vendored dossier library.
