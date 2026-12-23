# @playwright/test

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^1.62.0`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 39 files
  - `playwright.config.ts`
  - `playwright.vscode.config.ts`
  - `scripts/capture-screenshots.mjs`
  - `tests/playwright/account-usage.e2e.ts`
  - `tests/playwright/authorization-callback.e2e.ts`
  - `tests/playwright/compaction-offer.e2e.ts`
  - `tests/playwright/compare-live.e2e.ts`
  - `tests/playwright/composer-media.e2e.ts`
  - `tests/playwright/composer-modes.e2e.ts`
  - `tests/playwright/composer.e2e.ts`
  - `tests/playwright/connection.e2e.ts`
  - `tests/playwright/context-warning.e2e.ts`
  - `tests/playwright/device-matrix-keyboard.e2e.ts`
  - `tests/playwright/device-matrix-layout.e2e.ts`
  - `tests/playwright/fake-recognition.ts`
  - `tests/playwright/first-run.e2e.ts`
  - `tests/playwright/fixtures.ts`
  - `tests/playwright/focus-view.e2e.ts`
  - `tests/playwright/matrix-helpers.ts`
  - `tests/playwright/mentions.e2e.ts`
  - `tests/playwright/model-fallback-notice.e2e.ts`
  - `tests/playwright/perf-webview.e2e.ts`
  - `tests/playwright/question.e2e.ts`
  - `tests/playwright/queued-approval.e2e.ts`
  - `tests/playwright/retry.e2e.ts`
  - ... and 14 more
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

The webview lane (`tests/playwright`, `playwright.config.ts`) and the real VS Code lane (`playwright.vscode.config.ts`).

## How we use it

`npm run test:playwright` (Chromium), plus `test:playwright:firefox` and `test:playwright:webkit` through `scripts/playwright-browser.mjs`, and `npm run test:vscode`. It needs `npx playwright install chromium`.

## Pitfalls and incidents

Screenshot baselines are named per operating system, and only `*-win32.png` ones are checked in (under `tests/playwright/*-snapshots`). Firefox and WebKit are not run by CI.

## Upgrade and security notes

Dev dependency `^1.62.0`, same minor as `playwright-core`. After a bump regenerate and inspect screenshot baselines.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
