# `--max-spend` counts money, not tokens (2026-12-24)

**Why.** A live run with `--max-spend 3.30` stopped after using about a seventh of that in provider cost. The account's
usage figures are token counts, and the guard read one token as one micro-dollar.

**Before.** Tokens used since the start were compared with the dollar limit as if they were micro-dollars.

**After.** Connector credit spent counts as before. Tokens are priced at the dearest listed price of the named model and
its fallback models (the model list the picker shows). With no named model or no listed price, the old count stays and the
stop message says the price is unknown. The CLI and the SDK's `maxSpendUsd` behave the same.

**Limits.** The token part is an estimate, not a bill: the server sends no cost for a plan-included call. A sub-agent on a
dearer model than the named one is under-priced. Goal mode in the editor still counts one micro-dollar per token.

Code: `src/headless/spend-rate.ts`, `spend-guard.ts`, `src/core/goal-spend.ts`. Test: `tests/unit/spend-rate.test.ts`.
