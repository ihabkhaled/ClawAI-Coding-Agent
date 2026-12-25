# Stack

What this answers: languages, frameworks, runtime, versions.

Part of the [project wiki](../index.md). One canonical home per fact -
link to it, never copy it. Current truth, history and future intent are
kept apart and labelled.

Current truth below is read from [package.json](../../../package.json), [tsconfig.json](../../../tsconfig.json),
[esbuild.mjs](../../../esbuild.mjs) and [.github/workflows/ci.yml](../../../.github/workflows/ci.yml) at version 1.148.0
(verified 2026-12-24). The full dependency list with versions is generated in [context/stack.md](../../../context/stack.md)
and each library has a page in [libraries](../libraries/README.md); this page does not repeat them. Where each folder of `src/` sits and which one may import which is in the
[module map](../../../context/module-map.md).

## Which languages, frameworks, runtimes and versions does this run on, and which versions are pinned deliberately?

Short answer: TypeScript 6 in strict mode, bundled by esbuild, running inside VS Code `^1.106.0` and, for the command line
and SDK, on Node `>=22.13.0`. Tests use Vitest 5, Playwright and the VS Code test runner. One native module family
(node-pty) needs care at install time.

## Languages

- **TypeScript** for `src/` and `tests/` (the `include` list in `tsconfig.json`, which also names the Playwright and Vitest config
  files). The webview is TypeScript too: the `lib` setting adds DOM types. `src/` holds 2229 `.ts` files: `services` 607 (557 at
  the top and 50 in `features/`), `core` 826, `sdk` 335, `infrastructure` 226, `headless` 100, `backend` 71, `webview` 44,
  `views` 16, plus four top-level files. The counts and the layer rules are in the [module map](../../../context/module-map.md).
- **JavaScript, ES modules (`.mjs`)** for `esbuild.mjs`, `eslint.config.mjs` and `scripts/` (build, release and ship tooling).
  One CommonJS file, `tests/extension-host/index.cjs`, is the entry the VS Code test runner loads.
- **JSON** for the manifest (84 `clawAI.*` settings, 152 commands and 12 keybindings in `package.json`), 13 locale sets (English plus
  12 languages in `package.nls*.json` and `l10n/`) and eight schemas in `schemas/`.
- **YAML** for four workflows in `.github/workflows` (`ci`, `release`, `security-scan`, `publish-wiki`).
- **Python** for the wiki and knowledge tooling in `skills/akinator/scripts/` (`python skills/akinator/scripts/<script>.py`).
  Which Python version is required:

  _Unknown - ask the owner and record the answer._

## Runtimes

| What                | Version                 | Where it is set                                                                       |
| ------------------- | ----------------------- | ------------------------------------------------------------------------------------- |
| Node, build and CLI | `>=22.13.0`             | `engines.node` in `package.json`                                                      |
| Node in CI          | 22.24.0                 | `.nvmrc`, read by every `setup-node` step (`node-version-file`)                       |
| Node in ship gate   | `node:22.24.0-bookworm` | `CI_NODE_IMAGE` in `scripts/ship-lib.mjs`, from `.nvmrc`                              |
| Node types          | `@types/node ^24.0.0`   | `package.json` devDependencies                                                        |
| VS Code engine      | `^1.106.0`              | `engines.vscode` in `package.json`; `@types/vscode ^1.106.0` (locked 1.106.0) matches |
| Bundle target       | `node20`                | `target` in every esbuild option in `esbuild.mjs`                                     |

- **One place for the build Node (2026-12-24).** `.nvmrc` holds the exact release that CI and the ship gate use. Before,
  both took a floating Node 22. A unit test refuses a second copy or a release below the security floor (22.24.0);
  to change it, [bump-node](../../../skills/bump-node/SKILL.md). `engines.node` is separate: it describes the editor's Node.
- **Node 22.13 or later** is needed to build and by the headless CLI and SDK (`dist/headless.mjs`, `dist/sdk.mjs`), against the
  same `/api/v1` backend ([SUPPORT_MATRIX](../../SUPPORT_MATRIX.md)). The extension itself runs on the Node that VS Code ships.
  Why the floor is 22.13 and not an earlier 22 release, and why bundles target `node20`:

  _Unknown - ask the owner and record the answer._

- **VS Code floor `^1.106.0` (raised from `^1.98.0` in 1.122.0).** Owner decision, 2026-11-28: raise the floor so the chat
  can live in the Secondary Side Bar (roadmap row F067, now SHIPPED). VS Code 1.106 added the
  `contributes.viewsContainers.secondarySidebar` contribution point; at 1.98 it did not exist. The cost is accepted: users on
  VS Code 1.98 to 1.105 stop receiving updates and stay on 1.121.0 ([risks](../risks/README.md),
  [drift entry](../drift/README.md), [feature page](../features/webview-views-commands.md)). `@types/vscode` is locked at
  1.106.0, the floor, so a call to an API newer than the floor does not compile; `npm run package:audit` fails when the two
  differ or when a `secondarySidebar` container is declared below 1.106.

- **The floor can now be exercised.** `scripts/run-extension-tests.mjs` runs the newest stable VS Code by default and the
  version in `CLAW_TEST_VSCODE_VERSION` when it is set, for example `CLAW_TEST_VSCODE_VERSION=1.106.0 npm run test:host`. No
  lane in `ci.yml` pins the floor. Whether CI should run the floor version on every push:

  _Unknown - ask the owner and record the answer._

- The `clawai` binary is `dist/headless.mjs` (`bin` in `package.json`); the extension entry is `dist/extension.js` (`main`).

## TypeScript settings

TypeScript is pinned to exactly `6.0.3`. `tsconfig.json` (`noEmit: true`, so TypeScript only type-checks; esbuild emits):

| Setting                      | Value                                                                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `target`, `lib`              | `ES2022`; `ES2022`, `DOM`, `DOM.Iterable`                                                                                                                                      |
| `module`, `moduleResolution` | `ESNext`, `Bundler`                                                                                                                                                            |
| `types`                      | `node`, `vscode`, `vitest/globals`                                                                                                                                             |
| `strict`                     | `true`                                                                                                                                                                         |
| Extra strictness             | `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `useUnknownInCatchVariables`, `forceConsistentCasingInFileNames` |
| Other                        | `skipLibCheck`, `resolveJsonModule`, `allowImportingTsExtensions: false`                                                                                                       |

- `tsconfig.sdk-types.json` extends it to emit declarations only, from `src/sdk/index.ts` into `dist/sdk-types`; `esbuild.mjs`
  then calls `emitSdkTypes()` to produce `dist/sdk.d.mts`, the SDK's public types.
- Typecheck is `npm run typecheck` (`tsc --noEmit`). The move to TypeScript 6 and Vitest 5 is dated 2026-09-17 and matches 1.71.0 by commit subject ([timeline](../history/timeline.md)).

## Bundler

esbuild `^0.28.1`, one script, `node esbuild.mjs` (`npm run build`; `--watch` for the extension and the browser runtime only).
Four outputs, all `platform: 'node'`, `target: 'node20'`, source maps on, not minified:

| Output                       | Format | Notes                                                                                                                                   |
| ---------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `dist/extension.js`          | CJS    | Entry `src/extension.ts`; `vscode` is external; `playwright-core` is redirected to the file below.                                      |
| `dist/playwright-runtime.js` | CJS    | `playwright-core` alone, loaded on first browser use so activation parses about 3 MB instead of about 10 MB (comment in `esbuild.mjs`). |
| `dist/headless.mjs`          | ESM    | The `clawai` CLI; never imports `vscode`; banner adds a shebang and a `require` shim for `cross-spawn`.                                 |
| `dist/sdk.mjs`               | ESM    | The SDK library; no entry side effects; same `require` shim.                                                                            |

- `dist/headless.mjs` and `dist/sdk.mjs` keep `playwright-core` external: it loads from `node_modules` on the first browser call and is
  never bundled there. `esbuild.mjs` also writes `THIRD_PARTY_NOTICES.txt`.
- The build also copies `browsers.json` from `playwright-core` and the native prebuilds into `dist/prebuilds` (below).
- No minification. Whether that is deliberate (debuggability, auditability) or just not needed:

  _Unknown - ask the owner and record the answer._

## Test frameworks

- **Vitest `5.1.2`** (exact) with `@vitest/coverage-v8` `5.1.2`. `vitest.config.ts`: Node environment, globals, `fsModuleCache`
  on (transforms were 54% of a run), tests in `tests/unit` (1009 test files) and `tests/integration` (17). `npm test` is `vitest run --coverage`. Coverage is the V8 provider with an explicit
  file list and thresholds of 85 for branches, functions, lines and statements. `vitest.live.config.ts` drives the live-backend lane
  (`npm run test:live-api`); `vitest.process.config.ts` drives the real-process lane in `tests/live-process`
  (`npm run test:live-process`, needs Docker). Neither is part of `npm test`.
- **Playwright Test `^1.62.0`**, two configs. `playwright.config.ts` runs `tests/playwright` against a webview fixture served on
  port 4178, Chromium by default (`CLAW_PLAYWRIGHT_BROWSER=firefox` or `webkit` picks another engine), dark scheme, reduced motion. `playwright.vscode.config.ts` runs `tests/vscode-e2e` against a real VS Code,
  one worker, 180 second timeout.
- **`@vscode/test-electron` `^3.1.0`** runs `tests/extension-host` inside a VS Code window. In CI it runs under `xvfb-run`; the
  script retries once ([release-ship-ci](../features/release-ship-ci.md)).
- **`node --test`** runs the seven readiness-lab test files in `tests/labs` (`npm run test:labs`).
- CI lanes (`ci.yml`): Version, Quality, Unit and coverage, Extension host, Webview end-to-end, Runtime dependency audit, then
  Package VSIX. See [testing-lanes-live-rounds](../features/testing-lanes-live-rounds.md) and [TESTING](../../TESTING.md).

## Browsers

- **For the agent's `browser.page` tool:** `playwright-core ^1.62.0` plus `chromium-bidi 0.4.33` (exact), driving an installed Chromium
  behind a local egress proxy ([tool-browser](../features/tool-browser.md)). No browser is shipped in the VSIX. `browsers.json`
  (copied from `playwright-core` at build) lists the revisions Playwright knows: Chrome for Testing 151.0.7922.34, Firefox 153.0,
  WebKit 26.5. Why `chromium-bidi` is a runtime dependency and pinned exactly:

  _Unknown - ask the owner and record the answer._

- **For tests:** CI installs Chromium only (`npx playwright install --with-deps chromium`) and the Playwright config defaults to it.
  Firefox and WebKit run the same webview tests only on demand (`npm run test:playwright:firefox`, `npm run test:playwright:webkit`),
  not in CI.

## Native modules and the Smart App Control trap

- **`node-pty ^1.1.0`** is used on Windows and macOS; **`@homebridge/node-pty-prebuilt-multiarch ^0.14.1`** on Linux. The choice is
  made at run time in `src/services/process-supervisor-service.ts` (`loadPty`). `esbuild.mjs` copies both packages' `prebuilds` into
  `dist/prebuilds`, and `.vscodeignore` drops only the `*.pdb` files there.
- **Install with `npm ci --ignore-scripts`** (CI does, in every job). On Windows with Node 24 the homebridge package's postinstall
  fails with `EINVAL` and aborts `npm ci`. If it does build a native build folder with a `.node` file in it, `npm run build` then fails with "No loader is
  configured for .node files". Delete that `build` directory; PTY still works from the prebuilds
  ([setup-a-fresh-worktree](../../../skills/setup-a-fresh-worktree/SKILL.md), [BASELINE_EVIDENCE](../../parity/BASELINE_EVIDENCE.md)).
- **Windows Smart App Control** can block `.node` binaries and stop local test runs; CI is then the gate
  ([TESTING](../../TESTING.md)). It affects test runs, not the product's runtime posture
  ([THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md)). Which binaries it blocked in this repository and the message it shows:

  _Unknown - ask the owner and record the answer._

## Lint and format

- ESLint `^9.39.4`, flat config, `typescript-eslint ^8.74.0` (`strictTypeChecked` and `stylisticTypeChecked`),
  `eslint-plugin-import-x ^4.18.1`, `eslint-plugin-security ^4.0.1`; `npm run lint` is `eslint . --max-warnings=0`; complexity limit 12.
- Prettier `^3.9.6`: single quotes, trailing commas, width 100, LF endings (`.prettierrc.json`).

## Runtime dependencies

Seven, matching `dependencies` in `package.json`: `zod ^4.6.7` (validation at every backend and webview boundary),
`cross-spawn ^7.1.1`, `jszip ^3.10.1`, `playwright-core ^1.62.0`, `chromium-bidi 0.4.33`, `node-pty ^1.1.0` and
`@homebridge/node-pty-prebuilt-multiarch ^0.14.1`.

## Development dependencies

Fifteen in `devDependencies`, none in the VSIX: `@playwright/test ^1.62.0`, `@types/cross-spawn ^6.0.6`, `@types/node ^24.0.0`,
`@types/vscode ^1.106.0`, `@vitest/coverage-v8 5.1.2`, `@vscode/test-electron ^3.1.0`, `@vscode/vsce ^4.1.1`, `esbuild ^0.28.1`,
`eslint ^9.39.4`, `eslint-plugin-import-x ^4.18.1`, `eslint-plugin-security ^4.0.1`, `prettier ^3.9.6`, `typescript 6.0.3`,
`typescript-eslint ^8.74.0` and `vitest 5.1.2`. The one override is `minimatch ^11.0.10` under `@vscode/vsce`.

## Packaging

- `npm run package` is `npm run build` then `scripts/package-extension.mjs`, which calls `@vscode/vsce ^4.1.1`. `.vscodeignore` keeps
  source, tests, docs, scripts, workflows, source maps and the knowledge folders (`context/`, `memory/`) out of the VSIX.
- Because `dist/prebuilds` is not excluded except for `*.pdb`, one VSIX carries every platform's prebuilds. The VSIX was 6.86 MB at
  1.97.0 ([DETAILED_CHANGELOG](../../releases/DETAILED_CHANGELOG.md)); the current size is not recorded on this page.
- The `package` job in `ci.yml` builds the VSIX, SHA-256 files, CycloneDX and SPDX SBOMs and provenance, and uploads them. The Release
  workflow publishes that same file to the VS Code Marketplace (`VSCE_PAT`, required) and to Open VSX when `OVSX_PAT` exists
  ([PUBLISHING](../../PUBLISHING.md), [release-ship-ci](../features/release-ship-ci.md)).
- `npm run package` and `npm run supply-chain` need a clean working tree.

## Upgrade policy

- **Batch the upgrades.** All open advisories and updates go into one change, not one release each. Evidence: 1.116.0 fixed all 23
  open advisories at once (vitest and its coverage plugin to 5.1.2, typescript-eslint 8.74, eslint-plugin-import-x 4.18, the rest by
  `npm audit fix`) and pinned `@vscode/vsce`'s `glob` and `minimatch` to patched versions through `overrides` in `package.json`.
  1.145.0 dropped the `glob` override: vsce 4 does not use it, so only the `minimatch ^11.0.10` override remains.
  A real finding is fixed by upgrading; only a false positive is dismissed, with a written reason ([RULES](../../RULES.md) rule 14b).
- **Upgrade linters in their own reviewed change.** eslint-plugin-import-x 4.18 raised 347 auto-fixable errors and typescript-eslint
  8.74 found 38 real issues, which a feature change would have hidden
  ([memory](../../../memory/README.md), [secure-every-change](../../../skills/secure-every-change/SKILL.md)).
- **`npm audit` must reach 0.** 1.116.0 and 1.145.0 report 0 vulnerabilities. The gates fail at moderate and above: `npm audit --audit-level=moderate`
  over every dependency in `.githooks/pre-push` and the Security scan workflow, and `npm audit --omit=dev --audit-level=high` in the
  CI audit lane. OSV-Scanner runs in the same workflow, on every push and pull request and weekly. Dependabot alerts and security updates are on since 2026-11-28 (a repository setting); the repo has no Dependabot configuration file. Whether a low-severity finding may stay open:

  _Unknown - ask the owner and record the answer._

- **Exact pins.** `typescript 6.0.3`, `vitest 5.1.2`, `@vitest/coverage-v8 5.1.2` and `chromium-bidi 0.4.33` carry no caret. Why:

  _Unknown - ask the owner and record the answer._

- **After a change to dependencies:** `package-lock.json` is committed and installed with `npm ci`. Regenerate the dependency map with
  `python skills/akinator/scripts/extract_stack.py --write` and the library pages with
  `python skills/akinator/scripts/extract_libraries.py --write`.

Review when: `package.json` dependencies, engines or overrides, `tsconfig*.json`, `esbuild.mjs`, a Vitest or Playwright config, or a workflow in `.github/workflows` changes.
Last verified: 2026-12-24 against version 1.148.0.
