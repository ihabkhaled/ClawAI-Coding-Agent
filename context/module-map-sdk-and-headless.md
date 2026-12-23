# Module map: SDK and headless CLI

> Every module family in `src/sdk/` and `src/headless/`, the editor-free half of the product.

This page covers `src/sdk/` (335 files), the library behind `dist/sdk.mjs`, and `src/headless/` (92 files plus `mcp/`
with 8), the program behind `dist/headless.mjs` (the `clawai` command). Neither imports `vscode`:
`tests/unit/sdk-host-free.test.ts` bundles `src/sdk/index.ts`, `src/headless/headless-main.ts` and
`src/headless/mcp/mcp-login-command.ts` and fails if the import graph reaches the editor. The two also share code:
33 `sdk` files import values from `headless` (arguments, sandbox, policy) and `headless` imports 37 files of `sdk`.
The CLI and the SDK also share `src/backend` through structural ports
([headless-cli](../docs/wiki/features/headless-cli.md), [sdk](../docs/wiki/features/sdk.md)).

## How to read a row

- **Most imported** are the three files of the family that most source files outside it import (types and constants files left out). Real program entry points are in the layer table of [module-map.md](module-map.md).
- **Imported by files in** counts importing source files outside the family, by folder. It is a count of files, not of call sites.
- **Tests** counts test files that import a file of the family or are named after one of its modules, with the folder
  of each (`unit`, `integration`, `live`, `playwright`...). A family with `0` has no direct test: look at its callers.
- **Includes** lists the module names. A name ending in `-*` is a prefix and its number is how many modules share it;
  a module is one `.ts` file plus its `.types.ts`, `.constants.ts` and `.schema.ts` neighbours.
- A row is a responsibility, not a package: the same folder holds all of them, and a module belongs to the first row
  whose pattern matches its name. If a module sits in a row that does not fit, say so in the change that moves it.

## Agent session and SDK entry

- **`index`, `agent-*`, `create-agent*`, run state** (52 files). The public SDK: `createAgent`, session, events, run budget, fallback and toolkit composition.
  - Most imported: `opt-in-toolkit.ts`, `runtime-failure.ts`, `create-agent.ts`. Imported by files in: sdk 52, headless 32, services 10.
  - Tests: 77 (unit 69, helpers 4, integration 3). Feature pages: [long-sessions-recovery](../docs/wiki/features/long-sessions-recovery.md), [models-routing-compare](../docs/wiki/features/models-routing-compare.md), [sdk](../docs/wiki/features/sdk.md).
  - Includes: `agent-context-*` (2), `agent-events`, `agent-file-*`, `agent-inputs`, `agent-run-*`, `agent-sdk`, `agent-spend-*`, `agent-tool-*`, `agent-toolkit`, `auto-continue`, `budget-profiles`, `create-agent-*` (3), `deferred-run`, `deferred-toolkit`, `deferred-tools`, `index`, `limit-failure`, `model-fallback`, `observed-toolkit`, `opt-in-*`, `prompt-images`, `run-budget`, `run-ended-*`, `run-lost`, `run-presence`, `runtime-failure`, `server-budget`, `session-credentials`, `toolkit-compose`, `tools-profile`.

## Agent team and orchestration

- **`agent-team-*`, `orchestrate-*`** (32 files). Parallel child agents: spawn, bus, worktree, narrow, patch, report; the orchestrate engine, graph, planner, runner and report.
  - Most imported: `agent-team-args.ts`, `agent-team.ts`, `orchestrate-format.ts`. Imported by files in: sdk 12, headless 8.
  - Tests: 18 (unit 17, helpers 1). Feature pages: [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md), [workspace-worktrees](../docs/wiki/features/workspace-worktrees.md).
  - Includes: `agent-team-*` (16), `orchestrate`, `orchestrate-conflicts`, `orchestrate-engine`, `orchestrate-format`, `orchestrate-graph`, `orchestrate-models`, `orchestrate-plan`, `orchestrate-report-*` (2), `orchestrate-runner`, `orchestrate-validate`.

## Shell and processes

- **`shell-*`, `command-*`, `process-watch-*`** (42 files). The shell and command tool, egress and secrets guards, background runs, and process watch.
  - Most imported: `command-tool.ts`, `command-confinement.ts`, `shell-tool.ts`. Imported by files in: sdk 34, headless 7, infrastructure 4.
  - Tests: 25 (unit 25).
  - Includes: `command-confinement`, `command-egress-*` (3), `command-tool-*` (9), `process-watch-*` (11), `shell-deny`, `shell-detect`, `shell-log`, `shell-refusal-*`, `shell-screen-*` (2), `shell-tool-*` (3).

## Browser tool

- **`browser-*`** (18 files). Browser tool definition, session, page actions, egress policy and redirect guard.
  - Most imported: `browser-egress-policy.ts`, `browser-tool-url.ts`, `browser-egress-proxy.ts`. Imported by files in: infrastructure 13, sdk 12, services 3, headless 1.
  - Tests: 18 (unit 17, helpers 1). Feature pages: [tool-browser](../docs/wiki/features/tool-browser.md).
  - Includes: `browser-call-deadline`, `browser-device-session`, `browser-egress`, `browser-egress-policy`, `browser-egress-proxy`, `browser-engine-proof`, `browser-page-actions`, `browser-page-target`, `browser-page-view`, `browser-redirect-guard`, `browser-session`, `browser-tool`, `browser-tool-url`, `browser-toolkit`.

## Files and write scope

- **`file-*`, `write-scope-*`, `workspace-*`, `private-files-*`** (40 files). File read, search and write tools, write-scope audit and guard, scoped rules, private files.
  - Most imported: `write-scope.ts`, `private-files-workspace.ts`, `scoped-rules-run.ts`. Imported by files in: sdk 93, headless 9, services 8, infrastructure 3.
  - Tests: 55 (unit 55). Feature pages: [file-creation](../docs/wiki/features/file-creation.md), [protected-paths](../docs/wiki/features/protected-paths.md), [sandbox-redaction-secrets](../docs/wiki/features/sandbox-redaction-secrets.md), [scoped-rules](../docs/wiki/features/scoped-rules.md) +1.
  - Includes: `file-creation-*` (3), `file-tools-*` (9), `private-files-*` (2), `protected-write-*`, `scoped-rules-*` (4), `workspace-tool-*` (2), `workspace-toolkit-*` (2), `write-scope-*` (7).

## Git and pull requests

- **`git-tools-*`, `pr-*`** (20 files). Local and remote git tools, pull-request tool and `gh` calls.
  - Most imported: `pr-tool.ts`, `git-tools.ts`, `pr-tool-gh.ts`. Imported by files in: services 6, sdk 5, infrastructure 2.
  - Tests: 11 (unit 11). Feature pages: [pull-request-review](../docs/wiki/features/pull-request-review.md), [tool-pull-requests](../docs/wiki/features/tool-pull-requests.md).
  - Includes: `git-tools`, `git-tools-args`, `git-tools-failure`, `git-tools-local`, `git-tools-remote`, `git-tools-remotes-list`, `git-tools-run`, `pr-repository`, `pr-runs`, `pr-tool`, `pr-tool-gh`, `pr-toolkit`.

## HTTP, contracts and network

- **`http-*`, `contract-*`, `pinned-*`** (30 files). HTTP request tool, host rules, API contract checks and imports (OpenAPI, Postman), pinned fetch and proxy.
  - Most imported: `http-host-rules.ts`, `pinned-fetch.ts`, `http-address.ts`. Imported by files in: infrastructure 17, sdk 17, services 7, headless 3.
  - Tests: 17 (unit 16, helpers 1). Feature pages: [tool-http](../docs/wiki/features/tool-http.md).
  - Includes: `contract-check`, `contract-import`, `contract-openapi`, `contract-postman`, `contract-runner`, `contract-tool`, `contract-toolkit`, `contract-values`, `http-address`, `http-host-*`, `http-tool-*` (9), `node-env-*`, `pinned-connection`, `pinned-fetch`.

## Knowledge, notes and plans

- **`knowledge-*`, `notes-*`, `task-plan-*`** (32 files). Knowledge index and search, notes store, project and thread memory, task plan store and tool.
  - Most imported: `knowledge-preamble.ts`, `knowledge-sanitize.ts`, `notes-store.ts`. Imported by files in: sdk 29, services 12, headless 4, infrastructure 3.
  - Tests: 20 (unit 19, integration 1). Feature pages: [knowledge-notes-memory](../docs/wiki/features/knowledge-notes-memory.md).
  - Includes: `knowledge-chunks`, `knowledge-corpus`, `knowledge-files`, `knowledge-glob-*`, `knowledge-ignore`, `knowledge-index`, `knowledge-preamble`, `knowledge-read`, `knowledge-sanitize`, `knowledge-search`, `knowledge-task`, `knowledge-tool`, `knowledge-toolkit`, `notes-store`, `notes-tool`, `project-memory-*` (3), `task-plan-*` (5), `thread-memory`.

## Code gates and done checks

- **`code-gates-*`, `done-checks`** (22 files). Detect and run the project checks (tests, lint, types), parse their output, and decide when a run is done.
  - Most imported: `done-checks.ts`, `repetition-guard-result.ts`, `code-gates-done-checks.ts`. Imported by files in: sdk 25, headless 9.
  - Tests: 16 (unit 16).
  - Includes: `code-gates-*` (14), `done-checks`, `repetition-guard-*` (2).

## Media, vision and documents

- **`media-*`, `vision-*`, `diagram-*`** (19 files). Image, media and diagram tools, vision models, transcription and document text.
  - Most imported: `vision-port-http.ts`, `vision-tool.ts`, `diagram-toolkit.ts`. Imported by files in: sdk 20, services 2, headless 2, backend 1.
  - Tests: 15 (unit 15). Feature pages: [media-creation](../docs/wiki/features/media-creation.md), [tool-file](../docs/wiki/features/tool-file.md), [vision-attachments-media](../docs/wiki/features/vision-attachments-media.md).
  - Includes: `diagram-tool`, `diagram-toolkit`, `document-text-*`, `media-creation-*` (4), `media-transcribe-*` (2), `vision-errors`, `vision-image-*` (2), `vision-models`, `vision-port-*`, `vision-tool`.

## Permissions and tool catalog

- **`permission-*`, `tool-*`** (21 files). Permission modes and the tool permission table, allowances, filters, aliases and the tool catalog size budget.
  - Most imported: `permission-modes.ts`, `tool-result-guard.ts`, `tool-alias.ts`. Imported by files in: sdk 33, headless 8.
  - Tests: 26 (unit 24, helpers 2). Feature pages: [permission-modes-approvals](../docs/wiki/features/permission-modes-approvals.md), [sdk](../docs/wiki/features/sdk.md).
  - Includes: `permission-mode-policy`, `permission-modes`, `tool-alias`, `tool-allowance`, `tool-catalog-budget`, `tool-catalog-report`, `tool-catalog-scenarios`, `tool-catalog-size`, `tool-filter`, `tool-permission-table`, `tool-result-guard`.

## Web, MCP and SSH toolkits

- **`web-*`, `mcp-toolkit`, `ssh-*`** (7 files). Web research, MCP and SSH read toolkits.
  - Most imported: `mcp-toolkit.ts`, `web-research-http.ts`, `web-toolkit.ts`. Imported by files in: sdk 10, headless 5.
  - Tests: 5 (unit 5). Feature pages: [tool-web-research](../docs/wiki/features/tool-web-research.md).
  - Includes: `mcp-toolkit`, `ssh-read-toolkit`, `web-research-http`, `web-toolkit`.

## Entry and arguments

- **`headless-main`, `headless-args-*`, `headless-cli`** (52 files). The `clawai` CLI: argument parsing, sign-in, sessions, approval, sandbox, scripts and result output.
  - Most imported: `headless-command-policy.ts`, `headless-session-store.ts`, `headless-transport.ts`. Imported by files in: sdk 47, headless 32.
  - Tests: 79 (unit 71, integration 6, helpers 2). Feature pages: [billing-usage-receipts](../docs/wiki/features/billing-usage-receipts.md), [cli-scripts-and-chat](../docs/wiki/features/cli-scripts-and-chat.md), [headless-cli](../docs/wiki/features/headless-cli.md).
  - Includes: `headless-account-*`, `headless-agent-*`, `headless-approval`, `headless-args-*` (11), `headless-cli`, `headless-command-*`, `headless-context`, `headless-done-*`, `headless-failure-*`, `headless-inputs`, `headless-list-*`, `headless-main`, `headless-output`, `headless-plan-*`, `headless-result`, `headless-sandbox`, `headless-script-*` (3), `headless-session-*` (2), `headless-sign-*`, `headless-slash-*`, `headless-spend-*` (2), `headless-thread`, `headless-transport`.

## Interactive chat

- **`chat-*`** (17 files). The interactive terminal chat: input, history, interrupt and commands.
  - Most imported: `terminal-text.ts`, `piped-input.ts`, `shared-sessions.ts`. Imported by files in: headless 17, sdk 1.
  - Tests: 6 (unit 6).
  - Includes: `chat-args`, `chat-cli`, `chat-commands`, `chat-history`, `chat-input`, `chat-interrupt`, `chat-terminal`, `piped-input`, `shared-sessions`, `terminal-text`, `token-session`.

## Runtime client and retries

- **`runtime-*`, `retry-*`** (23 files). Runtime event stream, error classes, retry policy, spend guard, structured output, import and orchestrate commands.
  - Most imported: `runtime-http-error.ts`, `retry-policy.ts`, `runtime-limit-reached-error.ts`. Imported by files in: sdk 26, headless 25, services 1, core 1.
  - Tests: 29 (unit 28, helpers 1). Feature pages: [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md).
  - Includes: `import-cli`, `orchestrate-args`, `orchestrate-cli`, `orchestrate-output`, `output-schema`, `retry-after`, `retry-policy`, `runtime-event-*`, `runtime-http-*`, `runtime-limit-*`, `runtime-rate-*`, `runtime-start-*`, `runtime-unavailable-*`, `spend-guard`, `structured-output`.

## Headless subfolders

- **`headless/mcp/`** (8 files). `clawai mcp login`: token file, loopback listener and URL open.
  - Most imported: `mcp-credential-variable.ts`, `mcp-login-command.ts`, `mcp-login-service.ts`. Imported by files in: headless 6.
  - Tests: 3 (unit 3).
  - Includes: `mcp-credential-variable`, `mcp-login`, `mcp-login-command`, `mcp-login-service`, `mcp-loopback`, `mcp-open-url`, `mcp-token-file`.

## Review when

A module family is added, renamed or removed, a layer rule in `eslint.config.mjs` changes, or a row's file count is
off by more than a handful. Counts were taken from the tree at version 1.148.0. Last verified: 2026-12-24.
