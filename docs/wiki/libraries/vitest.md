# vitest

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `5.1.2`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 749 files
  - `tests/helpers/editor-proxy.ts`
  - `tests/helpers/orchestrate-fixture.ts`
  - `tests/helpers/rebinding.ts`
  - `tests/helpers/runtime-resume-harness.ts`
  - `tests/helpers/team-fixture.ts`
  - `tests/integration/attachment-backend-client.test.ts`
  - `tests/integration/backend-client.test.ts`
  - `tests/integration/backend-response-bounds.test.ts`
  - `tests/integration/backend-session-lifecycle.test.ts`
  - `tests/integration/backend-silent-refresh.test.ts`
  - `tests/integration/headless-cli-automation.test.ts`
  - `tests/integration/headless-cli.test.ts`
  - `tests/integration/headless-credit-fallback.e2e.test.ts`
  - `tests/integration/model-fallback.test.ts`
  - `tests/integration/panel-resilience.e2e.test.ts`
  - `tests/integration/playwright-browser-driver-real.test.ts`
  - `tests/integration/runtime-protocol-backend-client.test.ts`
  - `tests/integration/runtime-resilience.test.ts`
  - `tests/integration/thread-memory.test.ts`
  - `tests/integration/zero-retention-backend-client.test.ts`
  - `tests/live/live-api-core.live.test.ts`
  - `tests/live/live-api-runners.live.test.ts`
  - `tests/live/live-api-runtime.live.test.ts`
  - `tests/setup/unhandled-rejection.setup.ts`
  - `tests/unit/access-token-expiry.test.ts`
  - ... and 724 more
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Unit and integration tests in TypeScript with a built-in coverage provider.

## How we use it

`vitest.config.ts`: include `tests/{unit,integration}/**/*.test.ts`, a 20-second test timeout, the on-disk module cache, and an 85 percent floor (statements, branches, functions, lines) on the files listed in `coverage.include`. Other configs: `vitest.live.config.ts` and `vitest.process.config.ts`. 1009 unit and 17 integration test files on 2026-12-24.

## Pitfalls and incidents

`coverage:scope` reads tracked files, so a new file must be staged first. Many tests drive real files, git and child processes; a busy machine once timed out a different one on each run (`docs/CI_FAILURES.md`).

## Upgrade and security notes

Dev dependency pinned at `5.1.2`, in step with `@vitest/coverage-v8`. After a bump run the unit lane with coverage. Why the exact pin: _Unknown - ask the owner and record the answer._

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
