# Token Launch Radar

[![make.fun - token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/MyBossIsAnAI/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/MyBossIsAnAI/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Launch value x token odds, held-out tested. Every one of the 758 snapshot
protocols is accounted: 198 ranked (no token, not a wrapped/staked/bridged/
CEX/versioned product), 416 already have a token, 144 set aside. All 40
watchlist protocols are ranked.

## The model (radar-3)

**Launch value** — a Huber size curve fitted on 118 traded peers
(log10 mcap = a + b x log10 TVL, slope about 0.51, so value grows slower
than TVL) plus a shrunk category offset (median residual x n/(n+6),
capped at half a decade). Walk-forward test, older peers fitted and newer
predicted: median miss about x2.2.

**Token odds** — a logistic model on 525 peers (size, age, 7-day momentum,
chain count, category token rate). Five-fold held-out: AUC about 0.78,
Brier about 0.19 against about 0.24 for the base rate. The exact figures
are computed by the model itself and shown on the dashboard cover.

**Implied value** = launch value x token odds, with a residual range.

**Costed farm plans** — every row carries an 8-step plan with capital
tiered by TVL, gas estimated by chain, 4% T-bill carry on locked capital,
attention hours, an exit rule, and a verdict: FARM (odds >= 40% and
implied >= $10M), MARGINAL (>= 25% and >= $3M), else WAIT.

## Honest caveats

Implied value is an odds-weighted estimate, not a prediction. Token odds
proxy launch likelihood from the peer record; they do not know any team's
plans. Most protocols on this board may never issue a token. Farm plans
describe ordinary onchain use and guarantee no airdrop.

## Run it

```
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot dir>
```

Node >= 22.18, standard library only. Writes `board.json`, `data.js`,
`dashboard/`, `screenshots/` and `dossier.json` (last, via the vendored
make.fun library). The dashboard renders offline: evidence cover, board
with filters, per-protocol detail, live-token comparables, methodology.

## Files

- `main.ts` — entry point and board gate
- `lib/model.ts` — the radar-3 model and costed farm plans
- `vendor/makefun-board.ts` — make.fun's dossier library, verbatim
- `dashboard/` — static single-page app, no network
- `screenshots/` — board, detail and filtered views
