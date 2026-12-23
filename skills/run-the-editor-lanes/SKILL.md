---
name: run-the-editor-lanes
description: Run the extension-host lane and the real-editor click-through lane on a developer machine without opening a window, by running them in Linux under a virtual display, including the engine-floor run.
---

# Run the editor lanes

Two lanes start a real VS Code: `npm run test:host` (activation and commands, `scripts/run-extension-tests.mjs`) and `npm run test:vscode` (the click-through lane, `playwright.vscode.config.ts`). On Windows and macOS they refuse to run, because a new window takes focus from the person at the machine (`scripts/desktop-window-guard.mjs`, rule 19 in `docs/RULES.md`). CI runs the host lane under `xvfb-run`. This is how to run them yourself.

## When to use

Run them before `npm run ship` when you changed `media/`, `src/webview/`, a command or view registration, activation, or a setting in `package.json`. `npm run ship` cannot run them (its Linux gate has no display) and GitHub finds the failure only after the push (`docs/CI_FAILURES.md`, row 24).

## When NOT to use

- You changed only `src/core`, `src/backend` or tests that need no editor: the unit lane (`docs/TESTING.md`) is enough.
- You want to look at the UI yourself: use the webview fixture (`skills/test-a-ui-with-the-browser-tool/SKILL.md`), not a real editor window.

## Procedure

1. Docker must be running. Stage new files first (`git add <path>`): the launcher refuses when untracked files exist, because they would not be tested.
2. Host lane: `npm run test:host:container`. Click-through lane: `npm run test:vscode:container`.
3. Engine floor (the oldest supported VS Code, `engines.vscode` in `package.json`): `CLAW_TEST_VSCODE_VERSION=1.106.0 npm run test:host:container`. Any other exact `x.y.z` works; anything else is refused. With none set, the newest stable is downloaded.
4. Read the output. The launcher prints which tree it tested: the working tree, including uncommitted changes, or `HEAD` when the tree is clean.
5. A failure here is a real failure. Fix the code or the test; do not retry until green. The script retries a failed launch once on its own (`scripts/retry-once.mjs`); the CI workflow adds no retry.

## What the container does

`scripts/host-tests-container.mjs` builds a small image (a Playwright base with the GTK libraries VS Code needs), streams `git archive` of the tree into it, runs `npm ci --ignore-scripts`, then `xvfb-run -a npm run test:host` or `npm run test:vscode`. Nothing is written to your repository and no window opens on your desktop.

## Failure modes

- "git add these first": untracked files exist; stage them.
- Docker not running or the image build fails: start Docker; the lane has no host fallback and must not be run on the desktop.
- "CLAW_TEST_VSCODE_VERSION must look like 1.106.0": give an exact version.
- Green here, red on GitHub: compare the VS Code version (newest stable here, newest stable there) and run the engine-floor step.

## Limits

- Only Chromium runs in CI; `npm run test:playwright:firefox` and `:webkit` exist but are on demand.
- `CLAW_ALLOW_DESKTOP_WINDOWS=1` lifts the guard for a person at the machine. An agent never sets it.
- Windows Smart App Control can block the native pty binaries for local runs; the container is not affected.

## Definition of done

The lane you needed (host, click-through, and the engine floor when `engines.vscode` or an API call changed) exited 0 in the container, and the output names the tree you meant to test.

## Where the code and tests are

`scripts/host-tests-container.mjs`, `scripts/host-tests-container-lib.mjs`, `scripts/run-extension-tests.mjs`, `scripts/desktop-window-guard.mjs`, `tests/extension-host/`, `tests/vscode-e2e/`, `tests/unit/desktop-window-guard.test.ts`. Lane overview: `docs/TESTING.md`.

Review when: the container launcher, `engines.vscode` or the desktop guard changes.
Last verified: 2026-12-24 against version 1.148.0.
