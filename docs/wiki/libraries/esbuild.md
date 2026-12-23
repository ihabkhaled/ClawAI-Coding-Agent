# esbuild

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^0.28.1`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 8 files
  - `esbuild.mjs`
  - `scripts/live-goal-stages.mjs`
  - `scripts/serve-webview-fixture.mjs`
  - `scripts/tool-catalog-size.mjs`
  - `tests/unit/env-proxy-rebinding.test.ts`
  - `tests/unit/process-watch-exit.test.ts`
  - `tests/unit/sdk-host-free.test.ts`
  - `tests/unit/sdk-lazy-imports.test.ts`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Fast bundling of the three outputs and the Playwright runtime file.

## How we use it

`esbuild.mjs` builds `dist/extension.js`, `dist/headless.mjs`, `dist/sdk.mjs` and `dist/playwright-runtime.js` (target `node20`, no minify, source maps kept out of the VSIX). Some scripts in `scripts/` also use it.

## Pitfalls and incidents

It has no `.node` loader, so a native `build/Release/*.node` file in the tree stops the build (see the node-pty page).

## Upgrade and security notes

Dev dependency `^0.28.1`. After a bump run `npm run build` and `npm run package:audit`, and compare the bundle sizes.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
