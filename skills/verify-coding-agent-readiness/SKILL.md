---
name: verify-coding-agent-readiness
description: Verify that a ClawAI Coding Agent build can perform a bounded coding task, recover from runtime disruption, and prove the installed VSIX behaves as packaged.
---

# Verify coding-agent readiness

Use this before a release that claims the extension can act as a coding agent.
A passing fixture test, model response, or build does not prove a shipped agent.

## When to use

Before a release that claims the extension can act as a coding agent.

## When NOT to use

A routine change with no agent-behavior claim; the normal gates are enough.

## Procedure

1. Run `npm run check`: format check, locale check (`l10n:verify`), lint, typecheck, absolute-path scan, surface inventory check, package audit, coverage scope, unit and integration tests with coverage, and build.
2. Exercise the maintained inventory of commands, settings, dropdown options, composer modes and visible actions through browser tests: `npm run inventory:verify` (the ledger is `docs/parity/SURFACE_INVENTORY.md`), `npm run test:playwright` (webview with a bridge) and, for the real editor, `npm run test:vscode:container`.
3. Package the exact VSIX (`npm run package`), install it into a disposable VS Code profile (`code --user-data-dir <tmp>/user-data --extensions-dir <tmp>/extensions --install-extension builds/clawai-coding-agent-<version>.vsix`), then run `npm run test:host:installed <tmp>/extensions` against that copy. `npm run lab:release-parity` compares the source, lockfile, VSIX, provenance and installed identities (its `readme-version` row still looks for the sentence `Version <x> is current`, which README does not use, so that row fails until the script is fixed). Like the other editor lanes, the installed-host run refuses to start on a desktop (`scripts/desktop-window-guard.mjs`, `docs/RULES.md` rule 19): run it in CI or a Linux container under a virtual display; `CLAW_ALLOW_DESKTOP_WINDOWS=1` is for a person at the machine, never an agent.
4. When an entitled provider and disposable workspace are available, require a live agent to read a fixture, create code, run it, and independently run its output: `npm run check:live` for one scenario, `node scripts/live-rounds.mjs` for the model-by-scenario matrix (`skills/run-live-rounds`). Both need `CLAW_LIVE_EMAIL` and `CLAW_LIVE_PASSWORD`.
5. Verify a tagged transport/state-store interruption resumes from the event cursor. Terminal, policy, tool, validation and budget errors must not be retried as transport errors. The tests are `tests/unit/runtime-stream-resume.test.ts`, `runtime-run-resume.test.ts`, `runtime-run-service-resume.test.ts` and `runtime-resumed-run.test.ts` (`docs/RULES.md` rule 2); `npm run test:live-process` and `npm run test:live-api` add real-stack lanes.
6. Exercise typed, server-owned research and record only provider, response status and redacted result count: `node scripts/live-rounds.mjs --scenarios=research-the-web,research-and-summarise`.

Use a disposable workspace. Keep Workspace Trust, secret/path exclusion, approval policy, CSP, response validation, provider entitlement and budgets enabled. Never place credentials, OAuth codes, cookies, tokens or private prompts in a report. Mark fixture, installed-host, live API and live-model evidence separately.

## Failure modes

- Treating a fixture pass or model reply as proof of a shipped agent.
- Retrying terminal, policy, tool, validation or budget errors as transport errors.
- Credentials or private prompts pasted into a report.

## Definition of done

All six checks ran, evidence is labelled fixture, installed-host, live API or live model separately, and anything not run is reported as not run.

## Review when

- A lane named here is added, renamed or removed in `package.json` scripts, `scripts/desktop-window-guard.mjs` changes what it refuses,
  or `scripts/labs/*` change what the release identity checks.

Last verified: 2026-12-24 against version 1.148.0.
