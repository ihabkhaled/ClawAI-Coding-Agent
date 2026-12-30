# Module map

> Where each responsibility lives in `src/`, which layer may import which, and who tests it.

This is the map of the code. It answers three questions fast: where does a responsibility live, which folder
may import which, and which tests cover it. It is a hand-written map over counts taken from the import graph, so a
family that moves is a one-line edit here, not a rewrite. The detail pages are:

- [module-map-services.md](module-map-services.md): `src/services/`, 607 files.
- [module-map-core.md](module-map-core.md): `src/core/`, 826 files.
- [module-map-infrastructure.md](module-map-infrastructure.md): `src/infrastructure/`, 226 files.
- [module-map-sdk-and-headless.md](module-map-sdk-and-headless.md): `src/sdk/`, 335 files, and `src/headless/`, 100 files.
- This page: `src/backend/`, `src/views/`, `src/webview/`, the top-level files, the boundaries and the folders outside `src/`.

Related: the written architecture is [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md), the build and bundles are in
[docs/wiki/services/README.md](../docs/wiki/services/README.md), the tools are in [docs/TOOLS.md](../docs/TOOLS.md)
and the dependency list is [stack.md](stack.md).

## Layers

`src/` holds 2229 files (version 1.148.0). Counts include `.types.ts`, `.constants.ts` and `.schema.ts` neighbours.

| Folder                | Files | Holds                                                                                         | Bundle that carries it                                   |
| --------------------- | ----- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `src/extension.ts`    | 1     | `activate`: composes every service, adapter and view. The only file that sees everything.     | `dist/extension.js` (`main`)                             |
| `src/views/`          | 16    | Tree views, status bar, notifications, the diff preview provider.                             | `dist/extension.js`                                      |
| `src/webview/`        | 44    | The chat webview provider, its messages and markup; `extras/` has one file per feature extra. | `dist/extension.js` (plus `media/`)                      |
| `src/services/`       | 607   | Application services, command wiring (`register-*`), `ConfigurationService`, `features/`.     | `dist/extension.js`                                      |
| `src/infrastructure/` | 226   | Tool executors, editor adapters (`vscode-*`), Playwright, hardened git, plugin and MCP I/O.   | `dist/extension.js`, `dist/headless.mjs`, `dist/sdk.mjs` |
| `src/backend/`        | 71    | The only HTTP boundary to the ClawAI backend: one client per area, zod contracts.             | all three                                                |
| `src/core/`           | 826   | Pure rules: schemas, policies, state machines, parsers, prompts, the Runtime V2 protocol.     | all three                                                |
| `src/sdk/`            | 335   | The agent library and its toolkits (files, shell, git, HTTP, browser, knowledge, code gates). | `dist/sdk.mjs`, `dist/headless.mjs`                      |
| `src/headless/`       | 100   | The `clawai` command: arguments, sign-in, sessions, chat, orchestrate, `mcp login`.           | `dist/headless.mjs` (`bin`)                              |
| top level             | 3     | `extension-test-api.ts` and `.types.ts` (test seam, see below) and `vitest-globals.d.ts`.     | the seam only in tests                                   |

Program entry points: `src/extension.ts` (editor), `src/headless/headless-main.ts` (CLI), `src/sdk/index.ts` (library),
and the browser engine is `playwright-core` built into the lazy file `dist/playwright-runtime.js` (`esbuild.mjs`).
`src/extension-test-api.ts` returns a test API only when the host runs in `ExtensionMode.Test`, so an installed
extension and a developer's F5 session cannot reach it; it skips run admission on purpose, which is why that gate must stay
the only way in.

## Layer boundaries

What a machine enforces today:

1. `import/no-cycle` and `import/order` (`eslint.config.mjs`, errors, `--max-warnings=0`).
2. A value import of `views` or `webview` is an error in `core`, `sdk`, `headless`, `backend`, `infrastructure` and
   `services`. Type imports are allowed, including an inline `type` specifier. Four files are exempt because they create the
   views they register: `src/services/features/agents-overview-feature.ts`, `src/services/features/specifications-feature.ts`,
   `src/services/register-chat-participant.ts` and `src/services/register-plugin-tree.ts`. The comment in the config says the
   list may only get shorter.
3. `vscode` cannot be imported in `core`, `sdk` and `headless`.
4. `tests/unit/sdk-host-free.test.ts` bundles `src/sdk/index.ts`, `src/headless/headless-main.ts` and
   `src/headless/mcp/mcp-login-command.ts` and fails if the graph reaches `vscode`.
5. `tests/unit/sdk-lazy-imports.test.ts` fails if `playwright-core` becomes an eager import.
6. `max-lines` 500 (blank and comment lines skipped), `complexity` 12, `no-console`, no `any`, no non-null assertion.

What is only a convention (stated in `CLAUDE.md`, not checked by a rule), with the exceptions found by reading import
statements on 2026-12-24:

- "Imports point down only." Not true as a hard rule. `infrastructure` imports `services` in 90 files, 89 of them types
  only (the one value import is `vscode-command-sandbox.ts`). `sdk` and `headless` import each other (33 `sdk` files import
  values from `headless`). `infrastructure` imports 17 value files from `sdk`. `core` imports types from `backend` (10) and
  `services` (2) and one value from `headless` (`headless-outcome.ts`). `backend` imports one type from `sdk`.
  `src/headless/mcp/mcp-login-service.ts` and `src/sdk/mcp-toolkit.ts` each import a value from `services`.
- "`src/infrastructure/` is the only place the `vscode` API is wrapped." In practice 252 files in `services`, 50 in
  `infrastructure`, 14 in `views`, 3 in `backend` (`backend-error-message.ts`, `limit-refusal-messages.ts`,
  `zero-retention-messages.ts`) and 2 in `webview` import `vscode`.
- "`src/backend/` is the only HTTP boundary." Other code that makes network calls is the `http.request` tool
  (`src/sdk/http-tool*.ts`), the browser, the web research tool and the MCP transports; these go through pinned fetch,
  not through `backend`. See [docs/SECURITY.md](../docs/SECURITY.md).

If a convention matters enough to protect, add a lint rule or a test and list it above; do not rely on this page.

## `src/backend/` (71 files)

## Core client and errors

- **`backend-*`, `contracts`, `session-refresher`** (18 files). The HTTP client, fetch, retry, response parsing, error messages and the zod contracts.
  - Most imported: `backend-client.ts`, `contracts.ts`, `backend-errors.ts`. Imported by files in: services 83, backend 27, core 7, infrastructure 5.
  - Tests: 75 (unit 60, integration 10, live 4). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [zero-retention-privacy](../docs/wiki/features/zero-retention-privacy.md).
  - Includes: `backend-client`, `backend-error-message`, `backend-errors`, `backend-fetch`, `backend-response`, `backend-retry`, `backend-runtime-client`, `contracts`, `integration-contracts`, `limit-refusal-messages`, `response-lease`, `session-refresher`, `zero-retention-guard`, `zero-retention-messages`.

## Resource clients

- **`*-client`** (41 files). One typed client per backend area: threads, models, files, artifacts, presence, organization policy, routines, reviews, usage and more.
  - Most imported: `pdf-text-client.ts`, `remote-session-client.ts`, `research-client.ts`. Imported by files in: services 53, sdk 16, backend 14, infrastructure 5.
  - Tests: 54 (unit 46, live 5, helpers 2). Feature pages: [billing-usage-receipts](../docs/wiki/features/billing-usage-receipts.md), [channels-mobile-pairing](../docs/wiki/features/channels-mobile-pairing.md), [chat-and-streaming](../docs/wiki/features/chat-and-streaming.md), [code-review](../docs/wiki/features/code-review.md) +11.
  - Includes: `agent-remote-*`, `artifact-client`, `channel-client`, `clawai-connections-*`, `credit-wallet-*`, `device-pairing-*`, `feedback-client`, `file-client`, `file-creation-*`, `incident-client`, `media-creation-*`, `model-access-*`, `model-catalog-*`, `organization-policy-*`, `pdf-text-*`, `presence-client`, `remote-job-*`, `remote-session-*`, `research-client`, `review-action-*`, `routine-client`, `thread-branch-*`, `thread-client`, `usage-breakdown-*`.

## Remote jobs, channels and media

- **others** (12 files). Remote sessions and jobs, channels, file and media creation transport, credit wallet and incident intake.
  - Most imported: `media-creation-error.ts`, `remote-session-contracts.ts`, `remote-session-fallback.ts`. Imported by files in: services 20, backend 10, core 4, sdk 4.
  - Tests: 12 (unit 12).
  - Includes: `channel`, `credit-wallet`, `file-creation-download`, `media-creation-download`, `media-creation-error`, `remote-job`, `remote-session-contracts`, `remote-session-fallback`, `runtime-deferred-tools.contracts`, `usage-breakdown-contracts`.

The endpoints the clients call are listed in [docs/API_CONTRACTS.md](../docs/API_CONTRACTS.md).

## `src/views/` (16 files)

## Views

- **`views/`** (16 files). Tree views (agents overview, attention, plugins, specs, state), status bar, notifications and the diff preview provider.
  - Most imported: `diff-preview-provider.ts`, `agents-overview-view.ts`, `attention-view.ts`. Imported by files in: services 7, extension 7.
  - Tests: 7 (unit 7). Feature pages: [billing-usage-receipts](../docs/wiki/features/billing-usage-receipts.md), [edits-review-undo](../docs/wiki/features/edits-review-undo.md), [plugins-hooks](../docs/wiki/features/plugins-hooks.md), [specs](../docs/wiki/features/specs.md) +2.
  - Includes: `agents-overview-items`, `agents-overview-view`, `attention-items`, `attention-view`, `claw-icon-path`, `diff-preview-provider`, `notification-controller`, `plugin-tree-provider`, `preview-draft-file-system`, `setup-context-key`, `specs-view`, `state-tree-provider`, `status-bar-controller`, `tree-probe`.

## `src/webview/` (44 files)

## Chat view and messages

- **`chat-*`** (27 files). Chat view provider, inbound and outbound messages, markup, compaction offer, selection and session registry.
  - Most imported: `chat-view-provider.ts`, `chat-navigation-markup.ts`, `chat-compaction-offer-host.ts`. Imported by files in: services 18, webview 16, extension 1.
  - Tests: 31 (unit 31). Feature pages: [chat-and-streaming](../docs/wiki/features/chat-and-streaming.md), [chat-navigation](../docs/wiki/features/chat-navigation.md), [localization-accessibility](../docs/wiki/features/localization-accessibility.md), [models-routing-compare](../docs/wiki/features/models-routing-compare.md) +2.
  - Includes: `chat-compaction-*` (3), `chat-compare-*`, `chat-composer-*`, `chat-extras`, `chat-history-*`, `chat-icons`, `chat-inbound-*`, `chat-markup`, `chat-navigation-*`, `chat-placement`, `chat-public-*`, `chat-selection-*`, `chat-session-*` (2), `chat-view-*` (2).

## Other

- **others** (5 files). Context meter and goal markup, prompt admission flow and setup actions.
  - Most imported: `context-meter-markup.ts`, `goal-mode-markup.ts`, `prompt-admission-flow.ts`. Imported by files in: webview 5.
  - Tests: 3 (unit 3). Feature pages: [workspace-worktrees](../docs/wiki/features/workspace-worktrees.md).
  - Includes: `context-meter-markup`, `goal-mode-markup`, `prompt-admission-flow`, `request-scope`, `setup-action`.

## Webview subfolders

- **`webview/extras/`** (12 files). Per-feature extras mounted into the chat webview (the sources of `media/extras/`).
  - Most imported: `answer-rich-extra.ts`, `browser-evidence-extra.ts`, `chat-navigation-extra.ts`. Imported by files in: webview 12.
  - Tests: 9 (unit 9). Feature pages: [conversation-branch](../docs/wiki/features/conversation-branch.md), [editor-readers](../docs/wiki/features/editor-readers.md), [model-team](../docs/wiki/features/model-team.md).
  - Includes: `answer-rich-extra`, `browser-evidence-extra`, `chat-navigation-extra`, `context-meter-extra`, `conversation-branch-extra`, `editor-readers-extra`, `goal-mode-extra`, `hunk-review-extra`, `model-team-extra`, `next-prompt-extra`, `prompt-improver-extra`, `slash-commands-extra`.

The browser side of the chat webview is plain files in `media/` (`chat.js`, `chat.css`, `extras/`, `walkthrough/`),
not built by esbuild. The webview host validates every message from it with zod and renders model text as text only.

## Outside `src/`

| Folder or file                                                      | Holds                                                                                                                                                                   |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/`, `tests/integration/`                                 | Vitest: 1024 and 17 files. Run by `npm test` with coverage. See [docs/TESTING.md](../docs/TESTING.md).                                                                  |
| `tests/live/`, `tests/live-process/`                                | Live API and live process lanes (`npm run test:live-api`, `npm run test:live-process`).                                                                                 |
| `tests/extension-host/`, `tests/vscode-e2e/`                        | The real editor host lanes (`npm run test:host`, `npm run test:vscode`). Linux, CI or a container only.                                                                 |
| `tests/playwright/`                                                 | The webview lane against a fixture page (`npm run test:playwright`).                                                                                                    |
| `tests/labs/`, `scripts/labs/`                                      | Tests and tools of the release and readiness labs (`npm run test:labs`, `lab:*`).                                                                                       |
| `tests/helpers/`, `tests/setup/`, `tests/fixtures/`, `tests/types/` | Shared test helpers, the unhandled-rejection setup, fixtures and test types.                                                                                            |
| `scripts/`                                                          | Release, packaging, audit, translation and lab scripts (about 100 `.mjs` files); see [docs/wiki/infra/tools-and-commands.md](../docs/wiki/infra/tools-and-commands.md). |
| `schemas/`                                                          | JSON Schemas for the `.clawai` files (agents, policy, plugin, MCP, workflow, marketplace, orchestrate plan, headless events).                                           |
| `media/`, `resources/`                                              | Webview assets, icons, the desktop helper and the signed elevation helper.                                                                                              |
| `l10n/`, `package.nls*.json`                                        | Runtime strings and the manifest strings in 13 locales (the base plus 12).                                                                                              |
| `docs/`, `context/`, `memory/`, `skills/`, `.ai/`                   | The knowledge layer. Not shipped in the VSIX (`.vscodeignore`).                                                                                                         |
| `.github/workflows/`, `.githooks/`                                  | CI (`ci.yml`, `release.yml`, `security-scan.yml`, `publish-wiki.yml`) and the pre-commit and pre-push hooks.                                                            |
| `builds/`, `dist/`, `coverage/`, `test-results/`                    | Output only. Ignored by git; never commit a VSIX.                                                                                                                       |

## Review when

A module family is added, renamed or removed, a layer rule in `eslint.config.mjs` changes, or a row's file count is
off by more than a handful. Counts were taken from the tree at version 1.148.0. Last verified: 2026-12-24.

## Added between 1.163.0 and 1.178.0

The counts above are from 1.148.0 and were not recomputed.

| Responsibility                                              | Files                                                                                                                                                                            |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool rows, details, live line, turn summary, plan checklist | `src/core/tool-row*`, `tool-detail*`, `turn-summary*`, `src/services/runtime-tool-rows*`, `media/extras/tool-*`, `turn-summary.*`, `plan-checklist.*`                            |
| Charts, sources and file cards in answers                   | `src/core/answer-chart*`, `answer-attachments*`, `src/services/answer-file-open.ts`, `media/extras/answer-attachments.*`                                                         |
| Answer Markdown, tables, links, direction                   | `src/core/answer-markdown*`, `answer-inline.ts`, `answer-table.ts`, `answer-link*`, `answer-direction.ts`, `text-direction*`                                                     |
| Mode selector, pickers, composer bar                        | `src/webview/chat-mode-markup*`, `extras/composer-bar-extra.ts`, `extras/pickers-extra.ts`, `media/extras/composer-bar.*`, `pickers.*`                                           |
| Panel pages                                                 | `src/services/panel-pages/`, `src/services/features/panel-pages-*`, `src/core/panel-page.types.ts`, `extras/panel-pages-extra.ts`                                                |
| Bypass, plain reads, permission reading                     | `src/core/bypass-permissions.ts`, `plain-read.ts`, `src/services/configuration-permission.ts`                                                                                    |
| Safe search results, run ownership                          | `src/core/searchable-path.ts`, `run-owner.ts`, `src/infrastructure/search-link-target.ts`                                                                                        |
| Stop, continue, timeouts                                    | `src/core/abort-race.ts`, `stop-grace.constants.ts`, `command-timeout*`, `src/services/runtime-budget-continuation*`, `runtime-cancel-on-abort.ts`, `runtime-abandoned-start.ts` |
