# playwright-core

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^1.62.0`
- **Kind:** runtime
- **Declared in:** `package.json`
- **Used in:** 12 files
  - `esbuild.mjs`
  - `src/infrastructure/browser-live-pages.constants.ts`
  - `src/infrastructure/playwright-browser-driver.ts`
  - `src/infrastructure/playwright-page-actions.types.ts`
  - `src/sdk/browser-page-actions.ts`
  - `src/sdk/browser-page-target.ts`
  - `src/sdk/browser-page-view.ts`
  - `src/sdk/browser-redirect-guard.ts`
  - `src/sdk/browser-session.ts`
  - `src/sdk/browser-session.types.ts`
  - `src/sdk/browser-tool.ts`
  - `tests/unit/playwright-page-actions.test.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

The `browser.page` tool and attach-browser need a real browser driver.

## How we use it

`esbuild.mjs` turns it into the lazy file `dist/playwright-runtime.js`, loaded on first browser use, so the activation bundle stays small (about 7 MB of what was a 10 MB bundle). The CLI and SDK keep it external. Chromium is not shipped: users run `npx playwright-core install chromium`. `browsers.json` is copied from the package at build.

## Pitfalls and incidents

Bundle weight. `tests/unit/sdk-lazy-imports.test.ts` fails if the library becomes an eager import.

## Upgrade and security notes

Runtime dependency `^1.62.0`; keep it on the same minor as `@playwright/test` (also `^1.62.0`). After a bump, rebuild and run the webview and browser lanes (`docs/TESTING.md`).

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
