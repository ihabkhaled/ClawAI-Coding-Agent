# Production Readiness Scorecard

> Historical record, captured 2026-08-26 for the 0.64.x line. Today's counts: version 1.148.0, 1009 unit and 17 integration test files, 150 files in the coverage scope; see `docs/TESTING.md`.

## Wave 1 verdict

**Eligible.** The evidence-weighted raw and enforced score is **92.35**.

All eleven category minima pass. No hard cap applies. The machine-readable input
is `docs/labs/READINESS_INPUT.json` and is evaluated by the tested
`calculateReadinessScore` function.

The two formerly failing categories now meet their conservative minima:

- session durability: 0.90 earned versus 0.90 required;
- recovery/idempotency: 0.90 earned versus 0.90 required.

Evidence includes fail-closed active-run recovery, restored cursor and budget,
20 repeated stress cycles, 1,158 source tests, 45 browser tests, source host
activation, and two installed-artifact workbench-command replays. Publication,
tagging, and remote release remain authorization gates and earn no points.

Review when: `vitest.config.ts` coverage include, `scripts/labs/*` or `docs/labs/READINESS_INPUT.json` changes, or a new lab evidence round is recorded.
Last verified: 2026-12-24 against version 1.148.0 (the numbers above are the 2026-08-26 record, not today's).
