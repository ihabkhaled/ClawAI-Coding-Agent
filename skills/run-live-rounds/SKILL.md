---
name: run-live-rounds
description: Run the live model-by-scenario matrix against a real ClawAI backend to prove which models can code. Use before a release or after changing agent execution, tools, or prompts.
---

# Run live rounds

`scripts/live-rounds.mjs` runs each scenario (`scripts/live-rounds.scenarios.mjs`) against
each model in a fresh workspace and thread. Assertions read the workspace, not the run's
own report. A failed round is recorded and the matrix continues.

## When to use

Before a release, or after changing agent execution, tools or prompts, to prove which models can code.

## When NOT to use

A unit or fixture check is enough, or no real backend is available (report the lane as not run).

## Procedure

1. Backend up and the dev stack current (it answers 502 while rebuilding; the script waits).
2. Choose models from the backend route `/connectors/available-models`
   (`src/backend/model-catalog-client.ts`). Default: `CLAW_ROUND_MODELS` or `kimi-k3`.
3. Run:

```bash
CLAW_LIVE_EMAIL=... CLAW_LIVE_PASSWORD=... node scripts/live-rounds.mjs \
  --models=kimi-k3,glm-5.2 --scenarios=git-commit --repeat=3 --json=rounds.json
```

Flags (always `--name=value`): `--models`, `--scenarios` (default: the 8 scenarios marked
`core: true` in `scripts/live-rounds.scenarios.mjs`; `all` runs every one, 16 today; or name
keys), `--repeat`, `--json`. Env: `CLAW_LIVE_EMAIL` and `CLAW_LIVE_PASSWORD` (required, exit 2
without them), `CLAW_LIVE_PROVIDER` (default `OLLAMA`), `CLAW_ROUND_MODELS`,
`CLAW_LIVE_BACKEND_URL` (the backend API base) and `NODE_EXTRA_CA_CERTS` when the backend uses
a local certificate authority. Exit code 1 when any round fails; a scenario with a `knownGap` is
printed with its reason every time and does not fail the run. Single-model smoke check:
`npm run check:live` (`CLAW_LIVE_MODEL`, default `kimi-k3`; one scenario).

4. Record the exact command, the result matrix and the failures as evidence
   (`docs/parity/`, readiness pack). A lane not run is reported as not run.

## Harness limits

- Command timeout 30 s, backend readiness wait 180 s, and a per-round budget of 20 model turns,
  30 tool calls and 5 minutes (`scripts/live-agent-session.constants.mjs`). A round that hits an
  HTTP 50x is run once more after the backend answers again.
- The token is re-authorised during the run; a long matrix outlives one access token.
- Planted facts change each round on purpose; do not hardcode them.
- Never commit credentials, or a `rounds.json` holding prompts you would not publish.

## Pitfalls

- 502s during a source rebuild are not model failures; rerun once the stack settles.
- Tool counts and model narration are not completion; only the workspace assertion counts.

## Definition of done

The exact command, result matrix and failures are recorded as evidence, judged by workspace assertions, with no credentials committed.

## Review when

- `scripts/live-rounds.mjs`, `scripts/live-rounds.scenarios.mjs`, `scripts/live-agent-check.mjs` or
  `scripts/live-agent-session*.mjs` change a flag, an env name, the default scenarios or a limit.

Last verified: 2026-12-24 against version 1.148.0.
