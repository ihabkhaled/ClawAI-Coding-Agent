# Testing strategy

What this is: the reference for every test lane, the npm script that runs it, and what runs on GitHub. Short form: [CLAUDE.md](../CLAUDE.md). Lane overview in the wiki: [Testing](wiki/testing/README.md). Manual acceptance: [UAT.md](UAT.md).

## Lanes

- Unit tests cover pure URL, redaction, session, context, SSE, model, edit, and
  workflow behavior, plus runtime schemas, host mapping, negotiation, ordered
  reduction, replay, epoch, terminal-state, and forward-compatibility rules.
- Integration tests exercise the real `BackendClient` against mocked Fetch
  responses, including refresh, every endpoint, invalid contracts, redaction,
  logout cleanup, and network errors.
- Package audit statically verifies command registration, Marketplace assets,
  Workspace Trust mode, absence of secret settings, webview CSP/nonce/DOM
  invariants, locale matrices, and VSIX exclusions.
- Extension-host tests download the newest stable VS Code (or the version named
  by `CLAW_TEST_VSCODE_VERSION`, for example the engine floor `1.106.0`), activate
  the built bundle in a copy of `tests/fixtures/workspace`, assert all commands
  exist, and enforce budgets: activation under 2 seconds
  (`tests/extension-host/activation.cjs`) and idle memory and timer growth
  (`tests/extension-host/perf.cjs`).
- Playwright serves the production webview markup, CSS, and JavaScript with a
  deterministic VS Code bridge. It covers responsive editor/sidebar layouts,
  local/manual model persistence, agent and permission modes, workspace
  fallback, streaming/completion/error states, theme tokens, browser errors,
  multi-tab history, token reconciliation, explicit diff review, and Windows
  screenshot baselines. The disconnected lane verifies that only the focused
  backend connection gateway is available, including its default URL,
  authorization progress, inline errors, and connected-state transition.
  `compare-live.e2e.ts` drives live Compare cards and the judge verdict with the
  host's own messages at 320, 400 and 768 pixels, left-to-right and
  right-to-left, dark and light, with contrast and overflow checks.
- Compare is replayed from a real captured run
  (`tests/fixtures/compare/real-compare-run.json`) through the real collector
  in `compare-live-stream.test.ts`; refresh the fixture from a live run when the
  server's stream changes.

Runtime security-critical pure modules aim for at least 95% statements,
branches, functions, and lines; no tool enforces that figure (the enforced floor is
85%, below). The VSIX is not scanned for native binaries: the extension ships
the native terminal dependencies `node-pty` and `@homebridge/node-pty-prebuilt-multiarch`
(`package.json` `dependencies`). `npm run package:audit` only checks that
tests, fixtures, maps, nested VSIX files and dot-directories are not packaged.

`npm test` enforces at least 85% lines, statements, functions, and branches
(`vitest.config.ts`) over a declared list of 150 `src/` files, not the whole tree.
VS Code adapters are validated in the extension host rather than mocked into
misleading unit coverage.

## What is in the tree (counted 2026-12-24)

| Folder                                                          | Files                                   | Run by                                                                                                                                   |
| --------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit`                                                    | 1009 `*.test.ts` (6 are `adv-*` passes) | `npm test`, `test:unit`                                                                                                                  |
| `tests/integration`                                             | 17 `*.test.ts`                          | `npm test`, `test:integration`                                                                                                           |
| `tests/extension-host`                                          | 7 suites and `index.cjs`                | `test:host`, `test:host:installed`                                                                                                       |
| `tests/playwright`                                              | 25 `*.e2e.ts`                           | `test:playwright` (and the Firefox and WebKit variants)                                                                                  |
| `tests/vscode-e2e`                                              | 9 `*.e2e.ts` (one is the live session)  | `test:vscode`                                                                                                                            |
| `tests/live`                                                    | 3 `*.live.test.ts`                      | `test:live-api`                                                                                                                          |
| `tests/live-process`                                            | 4 `*.live.test.ts`                      | `test:live-process`                                                                                                                      |
| `tests/labs`                                                    | 7 `*.test.mjs`                          | `test:labs`, in the `unit` job                                                                                                           |
| `tests/helpers`, `tests/setup`, `tests/fixtures`, `tests/types` | support files                           | imported by the lanes; `tests/types/sdk-public-api.ts` is type-checked by `npm run typecheck` (`tsconfig.json` includes `tests/**/*.ts`) |

The number of test cases and the latest coverage percentages are not recorded for
a recent build. Last recorded run: [RELEASE_EVIDENCE](labs/RELEASE_EVIDENCE.md)
(2026-08-26, 0.64.4).

_Unknown - ask the owner and record the answer._

## Commands

```bash
npm run test:unit
npm run test:integration
npm test
npm run package:audit
npm run test:host            # Linux, CI, or: npm run test:host:container
npx playwright install chromium
npm run test:playwright
npm run check
```

## Manual testing

Use the checklist in [UAT.md](UAT.md) against both a loopback backend and an
HTTPS deployment. Never use production credentials in recordings or issue
attachments.

## Lanes and scripts (verified 2026-12-24 against 1.148.0)

The extension's `CLAUDE.md` is the short form; this is the reference. "GitHub"
means a job in `.github/workflows/ci.yml` (jobs `version`, `quality`, `unit`,
`extension-host`, `webview`, `audit`, `package`, all on `ubuntu-latest`, the Node in `.nvmrc`).
The Security scan workflow (`security-scan.yml`: `gitleaks`, `dependencies`) is
separate.

| Script                                                     | What it runs                                                                                                                                                                                                                                                                                             | Where it runs                                                                                                                                                        |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                                            | `check:quality`, then `check:unit`, then `build`. `prepublishOnly` runs it.                                                                                                                                                                                                                              | Locally and in `npm run preflight`. GitHub runs its two halves as separate jobs.                                                                                     |
| `npm run check:quality`                                    | `format:check`, `l10n:verify`, `lint`, `typecheck`, `scan:paths`, `inventory:verify`, `package:audit`                                                                                                                                                                                                    | GitHub job `quality`                                                                                                                                                 |
| `npm run check:unit`                                       | `coverage:scope`, then `npm test`                                                                                                                                                                                                                                                                        | GitHub job `unit` ("Unit and coverage")                                                                                                                              |
| `npm test`                                                 | `vitest run --coverage` over `tests/unit` and `tests/integration` (`vitest.config.ts`, 20 s test timeout, v8 coverage, 85% floor)                                                                                                                                                                        | GitHub, inside `unit`                                                                                                                                                |
| `npm run test:unit`, `test:integration`                    | `vitest run tests/unit` or `tests/integration`                                                                                                                                                                                                                                                           | Locally. Faster, no coverage.                                                                                                                                        |
| `npm run coverage:scope`                                   | `scripts/labs/verify-coverage-scope.mjs`                                                                                                                                                                                                                                                                 | GitHub, inside `unit`                                                                                                                                                |
| `npm run package:audit`                                    | `scripts/package-audit.mjs`                                                                                                                                                                                                                                                                              | GitHub, inside `quality`                                                                                                                                             |
| `npm run test:host`                                        | `build`, then `scripts/run-extension-tests.mjs`. Retries once, with a fresh workspace copy, because the editor window sometimes never comes up (`scripts/retry-once.mjs`).                                                                                                                               | GitHub job `extension-host` (`xvfb-run -a npm run test:host`). On Windows and macOS it refuses to start (rule 19).                                                   |
| `npm run test:host:container`                              | `scripts/host-tests-container.mjs`: the same lane in a Linux container under xvfb, on the working tree; new untracked files are included automatically. `CLAW_CONTAINER_NAME=<name>` names the container so two people can run at once, `CLAW_LANE_SPECS=a.ts,b.ts` runs only those files. Needs Docker. | Locally only. `CLAW_TEST_VSCODE_VERSION=1.106.0` runs the engine floor.                                                                                              |
| `npm run test:host:installed <extensions-dir>`             | `scripts/run-installed-extension-tests.mjs`: the same assertions against the installed VSIX in a disposable extensions directory                                                                                                                                                                         | Not in CI. Run by hand after packaging, on Linux (it refuses to open a window on Windows and macOS).                                                                 |
| `npm run test:playwright`                                  | `playwright test` (`playwright.config.ts`: Chromium, headless, `tests/playwright/*.e2e.ts`, served by `scripts/serve-webview-fixture.mjs`, 30 s per test, no retries)                                                                                                                                    | GitHub job `webview`, Chromium only. Needs `npx playwright install chromium`.                                                                                        |
| `npm run test:playwright:firefox`, `:webkit`               | The same page tests in Firefox or WebKit (`scripts/playwright-browser.mjs`, which sets `CLAW_PLAYWRIGHT_BROWSER`)                                                                                                                                                                                        | Locally only. CI installs Chromium only. Whether a release was ever checked in these engines is not recorded: _Unknown - ask the owner and record the answer._       |
| `npm run test:vscode`                                      | `package`, then `playwright test --config playwright.vscode.config.ts` (`tests/vscode-e2e`, one worker, 180 s per test, no retries)                                                                                                                                                                      | Not in CI. Needs Linux (refuses on Windows and macOS).                                                                                                               |
| `npm run test:vscode:container`                            | The same lane in the Linux container (`scripts/host-tests-container.mjs vscode`)                                                                                                                                                                                                                         | Locally only. Needs Docker.                                                                                                                                          |
| `npm run test:live-api`                                    | `vitest run --config vitest.live.config.ts` (`tests/live/*.live.test.ts`, sequential, 120 s per test, `--use-system-ca`)                                                                                                                                                                                 | Not in CI. Needs a running ClawAI stack and an account.                                                                                                              |
| `npm run test:live-process`                                | `vitest run --config vitest.process.config.ts` (`tests/live-process/*.live.test.ts`: contract tool, database read-only, `ssh.read`, sub-agent files)                                                                                                                                                     | Not in CI. Needs Docker; starts throwaway containers and local servers.                                                                                              |
| `npm run check:live`                                       | `scripts/live-agent-check.mjs`: a real model, through the real HTTP contract, reads, writes, runs and fixes a program; the last check runs it in a separate process. Needs `CLAW_LIVE_EMAIL` and `CLAW_LIVE_PASSWORD`.                                                                                   | Not in CI. Needs a running stack and a paid model call. `scripts/live-rounds.mjs` runs the scenario matrix.                                                          |
| `npm run test:labs`                                        | `node --test "tests/labs/*.test.mjs"`                                                                                                                                                                                                                                                                    | GitHub, inside `unit`, after `check:unit`. These are the lab script tests (coverage-scope, release-parity, readiness-score and others). Not part of `npm run check`. |
| `npm run security:check`                                   | `scripts/security-check.mjs`: `npm audit` over every dependency (moderate and above), gitleaks if installed, open GitHub alerts if `gh` is signed in. A check that cannot run is SKIPPED, never PASS.                                                                                                    | Locally. GitHub's Security scan workflow runs gitleaks, `npm audit` and OSV-Scanner on every push and pull request, and weekly.                                      |
| `npm run preflight`, `npm run ship`                        | Docker, `node:<.nvmrc>-bookworm`, non-root: install, `l10n:build` plus a diff, `npm run check`, `npm audit --omit=dev --audit-level=high` on `git archive HEAD`. `ship` then pushes and watches CI and Release.                                                                                          | Locally; needs Docker. Not part of GitHub.                                                                                                                           |
| `npm run inventory:surface` / `inventory:verify`           | `scripts/generate-surface-inventory.mjs [--check]`                                                                                                                                                                                                                                                       | `inventory:verify` runs on GitHub inside `quality`. Run `inventory:surface` after adding a command, view, setting or tool.                                           |
| `npm run lab:release-parity`, `lab:score`, `lab:bootstrap` | `scripts/labs/*`                                                                                                                                                                                                                                                                                         | Locally. Release evidence and readiness scoring.                                                                                                                     |
| `npm run l10n:build`                                       | `scripts/generate-locales.mjs`                                                                                                                                                                                                                                                                           | Locally. Regenerates `l10n/`, `package.nls.json` and `package.nls.*.json`.                                                                                           |
| `npm run docs:tools`, `permissions:matrix`                 | Regenerate `docs/TOOLS.md` and `docs/PERMISSION_MATRIX.md`                                                                                                                                                                                                                                               | Locally. `tests/unit/tools-doc.test.ts` and `permission-matrix.test.ts` fail when they are stale.                                                                    |
| `npm run package`, `npm run supply-chain`                  | `build` plus `scripts/package-extension.mjs` (VSIX under `builds/`); SBOMs (CycloneDX, SPDX) and provenance                                                                                                                                                                                              | GitHub job `package`, after every other job passes.                                                                                                                  |

### Gotchas that have failed real runs

- **`coverage:scope` reads git-tracked files** (`git ls-files 'src/**/*.ts'`).
  A new source file that is not yet `git add`-ed is invisible to it, so it can
  pass while the file is uncovered, or fail on the next commit. Stage new files
  first. It requires every named critical file and everything under
  `src/core/runtime/` to be inside the vitest coverage include list.
- **`l10n:verify` diffs against git.** It regenerates, then runs
  `git diff --exit-code -- l10n package.nls.json package.nls.*.json`. The
  regenerated files must be staged (or committed) or it fails. Translation
  blocks in `scripts/*-translations.mjs` are consulted last; a brand name that
  is the same in all 13 locales must be a plain constant, not `l10n.t`.
- **`package:audit` searches for registration.** A contributed command counts
  only when its id appears in `extension.ts`, in a `src/**/*.ts` file that
  contains `registerCommand`, or in a `*.constants.ts` file. A command added to
  `package.json` alone fails.
  It also requires a `## <version>` heading in `CHANGELOG.md`, no VSIX at the
  repo root, and no secret settings.
- **Count tests move with the surface.** Adding a command, view, setting or
  tool changes `tests/unit/contributed-commands.test.ts` and the surface
  inventory row count.
- **Line endings.** `.gitattributes` forces `eol=lf`; do not mass-rewrite to
  clear CRLF phantom diffs.
- **`supply-chain` requires a clean source tree** (`scripts/generate-supply-chain.mjs`
  stops on uncommitted files). `package` does not check; see
  [PUBLISHING.md](PUBLISHING.md).
- **Native binaries.** On Windows, Smart App Control can block `.node` binaries
  and stop local test runs; CI is then the gate.
- **Fresh worktree.** `npm ci --ignore-scripts` first (see
  `skills/setup-a-fresh-worktree/SKILL.md`).

### What `check` does not prove

Unit tests cover the pure modules (mailbox, scheduler, worktree, MCP protocol
and OAuth, plugin manifest and marketplace, sandbox wrappers, remote and runner
policy, artifact scrub, zero retention, OTLP, usage). Backend clients are
covered with mocked Fetch in `tests/integration`. Real MCP servers, real
sandboxes (bubblewrap, seatbelt, docker), Jupyter kernels, `gh` and
osv-scanner are not exercised by `check`; a claim about them needs the host
lane or a manual run recorded in a delivery report. The 2026-09-30 backend
routes (rewind, active-run, artifacts, prompt routines, runner credentials,
usage breakdown, policy guardrails) have mocked-Fetch tests in `tests/integration`
and a live check in `tests/live` (`npm run test:live-api`). That live lane is not
in CI. When it last ran against a stack is not recorded in the tree:
_Unknown - ask the owner and record the answer._

## Before you push

`npm run preflight` runs, in a Docker container as an unprivileged Linux user, the same steps as GitHub's CI (install, localization, `npm run check`, `npm audit --omit=dev --audit-level=high`) against `git archive HEAD`, so uncommitted changes are not tested. It exists because a green run on Windows, in a dirty tree, is not evidence about a commit on GitHub. The webview Playwright and extension-host suites are not part of it; run `npm run test:playwright` (Chromium) and `npm run test:host:container` yourself when you touched `media/`, `src/webview/` or command registration. The pre-push hook (`.githooks/pre-push`) runs `npm audit --audit-level=moderate` and gitleaks; neither hook runs tests.

## Limits

- No lane runs on Windows or macOS in CI: every GitHub job is `ubuntu-latest`. Windows screenshot baselines (`expectWindowsScreenshot`) are skipped there.
- The real-editor lanes and all live lanes are not in CI.
- No chaos, fuzz, mutation, broad-scale or resource-pressure lane exists ([KNOWN_LIMITATIONS](labs/KNOWN_LIMITATIONS.md)).
- Engine floor: CI tests the newest stable VS Code only. The floor (`1.106.0`) is a manual run with `CLAW_TEST_VSCODE_VERSION`.

## Where the code and tests are

Configs: `vitest.config.ts`, `vitest.live.config.ts`, `vitest.process.config.ts`, `playwright.config.ts`, `playwright.vscode.config.ts`. Launchers: `scripts/run-extension-tests.mjs`, `run-installed-extension-tests.mjs`, `host-tests-container.mjs`, `playwright-browser.mjs`, `desktop-window-guard.mjs`, `retry-once.mjs`. Gates: `scripts/package-audit.mjs`, `scripts/labs/verify-coverage-scope.mjs`, `scripts/ship.mjs`. Guard tests: `tests/unit/desktop-window-guard.test.ts`, `tests/labs/retry-once.test.mjs`, `tests/labs/coverage-scope.test.mjs`.

## Review when

- A script is added or renamed in `package.json`, or a lane is added to or removed from `.github/workflows/ci.yml`.
- A test folder is added, or the counts above move noticeably.
- The coverage include list, threshold or the named critical files change.

Last verified: 2026-12-24 against version 1.148.0.

## GitHub features without GitHub

Merge-conflict resolution, "Review my changes" and automatic pull request review are tested on real local git
repositories in a temp folder (`tests/helpers/real-git-scenarios.ts`) and on the fake GitHub in
`tests/helpers/fake-github-*` (a local server plus a fake `gh`). No call goes to the real GitHub and no model is
paid for: the model is a scripted stand-in. The tests cover success, rate limit, no permission, a stop, and hostile
pull request or conflict text, which may never widen what the agent does (read-only reviewers, no write to GitHub,
no file outside the conflicted ones). Files: `real-git-merge-conflict`, `real-git-review-my-changes` and
`fake-github-pull-request-review` under `tests/unit/`.
