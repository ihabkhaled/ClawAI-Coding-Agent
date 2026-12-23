# Module map: infrastructure

> Every module family in `src/infrastructure/`: tool executors, editor adapters, browser, git and plugin I/O.

This page covers `src/infrastructure/` (210 files and `mcp/` with 16). Infrastructure turns a decision made in
`core` into a real effect: it runs the tools, wraps the editor API (`vscode-*`), drives Playwright, spawns processes and
reads and writes state files. A new tool is a schema and policy in `core`, an executor here and a registration in
`src/services/runtime-studio-registrations.ts` ([add-a-runtime-tool](../skills/add-a-runtime-tool/SKILL.md)).
The map of all folders is [module-map.md](module-map.md).

## How to read a row

- **Most imported** are the three files of the family that most source files outside it import (types and constants files left out). Real program entry points are in the layer table of [module-map.md](module-map.md).
- **Imported by files in** counts importing source files outside the family, by folder. It is a count of files, not of call sites.
- **Tests** counts test files that import a file of the family or are named after one of its modules, with the folder
  of each (`unit`, `integration`, `live`, `playwright`...). A family with `0` has no direct test: look at its callers.
- **Includes** lists the module names. A name ending in `-*` is a prefix and its number is how many modules share it;
  a module is one `.ts` file plus its `.types.ts`, `.constants.ts` and `.schema.ts` neighbours.
- A row is a responsibility, not a package: the same folder holds all of them, and a module belongs to the first row
  whose pattern matches its name. If a module sits in a row that does not fit, say so in the change that moves it.

## Tool executors

- **`*-tool-executor`** (66 files). One executor per agent tool: takes a validated tool call from `core`, does the real work (files, git, browser, shell, HTTP...) and returns an outcome. Registered by `src/services/runtime-studio-registrations.ts`.
  - Most imported: `vscode-filesystem-tool-executor.ts`, `end-conversation-tool-executor.ts`, `notify-user-tool-executor.ts`. Imported by files in: services 64, infrastructure 40, sdk 2, views 1.
  - Tests: 66 (unit 63, live-process 2, helpers 1). Feature pages: [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md), [code-review](../docs/wiki/features/code-review.md), [editor-readers](../docs/wiki/features/editor-readers.md), [knowledge-notes-memory](../docs/wiki/features/knowledge-notes-memory.md) +13.
  - Includes: `advisor-tool-*`, `agent-board-*`, `agent-mailbox-*`, `artifact-tool-*`, `ask-user-*`, `browser-tool-*`, `container-tool-*`, `contract-tool-*` (2), `database-tool-*`, `dependency-audit-*`, `desktop-tool-*`, `development-service-*`, `diagram-tool-*`, `editor-tool-*` (2), `elevation-tool-*`, `end-conversation-*`, `evidence-tool-*`, `file-creation-*`, `flagship-tool-*`, `git-tool-*`, `goal-tool-*`, `http-request-*`, `integration-tool-*`, `intelligence-tool-*`, `knowledge-tool-*`, `mcp-tool-*`, `media-creation-*`, `monitor-tool-*`, `notebook-tool-*`, `notify-user-*`, `planning-tool-*`, `process-supervisor-*`, `pull-request-*`, `quality-tool-*`, `remote-trigger-*`, `review-tool-*`, `run-journal-*`, `sarif-import-*`, `schedule-tool-*`, `shell-script-*`, `ssh-read-*` (2), `structured-command-*`, `sub-agent-*`, `tool-search-*`, `vscode-filesystem-*`, `web-research-*`, `workflow-store-*`, `worktree-tool-*`.

## VS Code adapters

- **`vscode-*`** (43 files). Wrappers around the editor API (documents, diagnostics, terminals, notifier, stores, hooks, workspace edits, run binding). The place `vscode` is meant to be wrapped.
  - Most imported: `vscode-file-transaction-adapter.ts`, `vscode-terminal-capture.ts`, `vscode-private-files.ts`. Imported by files in: services 60, infrastructure 12, extension 7.
  - Tests: 36 (unit 35, integration 1). Feature pages: [after-edit-checks](../docs/wiki/features/after-edit-checks.md), [edits-review-undo](../docs/wiki/features/edits-review-undo.md), [knowledge-notes-memory](../docs/wiki/features/knowledge-notes-memory.md), [notebooks](../docs/wiki/features/notebooks.md) +4.
  - Includes: `vscode-command-*`, `vscode-context-*`, `vscode-cross-*`, `vscode-dependency-*`, `vscode-development-*`, `vscode-document-*`, `vscode-editor-*` (2), `vscode-file-*` (3), `vscode-filesystem-*`, `vscode-git-*`, `vscode-hook-*`, `vscode-intelligence-*`, `vscode-media-*`, `vscode-mention-*`, `vscode-monitor-*`, `vscode-notebook-*` (2), `vscode-observability-*`, `vscode-opt-*`, `vscode-plugin-*`, `vscode-private-*`, `vscode-pull-*`, `vscode-quiet-*`, `vscode-run-*`, `vscode-runtime-*` (4), `vscode-sandbox-*`, `vscode-sarif-*`, `vscode-skill-*`, `vscode-sub-*` (2), `vscode-terminal-*`, `vscode-user-*`, `vscode-workflow-*`, `vscode-workspace-*` (3).

## Browser and Playwright

- **`browser-*`, `playwright-*`** (17 files). Playwright driver, launch, page actions and state capture; browser evidence capture and files; live pages and egress.
  - Most imported: `browser-engine-setting.ts`, `browser-evidence-capture.ts`, `browser-evidence-files.ts`. Imported by files in: services 9, infrastructure 1.
  - Tests: 8 (unit 7, integration 1). Feature pages: [tool-browser](../docs/wiki/features/tool-browser.md).
  - Includes: `browser-engine-setting`, `browser-evidence-capture`, `browser-evidence-files`, `browser-live-pages`, `browser-session-egress`, `playwright-browser-driver`, `playwright-browser-launch`, `playwright-browser-state-capture`, `playwright-page-actions`.

## Git and worktrees

- **`git-*`, `hardened-git`, `worktree-*`, `workspace-*`** (27 files). Hardened git, worktree preparation and copy, workspace scans, bounded command launch, sandbox host probe and process termination.
  - Most imported: `bounded-command-runner.ts`, `hardened-git.ts`, `spawn-from-path.ts`. Imported by files in: infrastructure 32, services 24, sdk 10, extension 1.
  - Tests: 31 (unit 31). Feature pages: [sandbox-redaction-secrets](../docs/wiki/features/sandbox-redaction-secrets.md), [scheduler-routines-cloud-runners](../docs/wiki/features/scheduler-routines-cloud-runners.md), [terminal](../docs/wiki/features/terminal.md), [tool-command-shell-process](../docs/wiki/features/tool-command-shell-process.md) +2.
  - Includes: `bounded-command-*`, `command-launch-*`, `command-sandbox-*` (3), `command-yield`, `commit-change-*`, `git-merge-*`, `git-own-*`, `hardened-git`, `process-terminator`, `runner-command-*`, `sandboxed-background-*`, `spawn-from-*`, `workspace-file-*`, `workspace-git-*`, `workspace-repository-*`, `workspace-scan`, `workspace-search-*`, `worktree-file-*`, `worktree-git`, `worktree-links`, `worktree-preparation`.

## Plugins and MCP

- **`plugin-*`, `mcp/*`** (8 files). Plugin archive, download and git clone with pinning and network guard; the MCP client (`mcp/`).
  - Most imported: `plugin-archive.ts`, `plugin-download.ts`, `plugin-git-clone.ts`. Imported by files in: services 6, headless 1.
  - Tests: 9 (unit 9). Feature pages: [plugins-hooks](../docs/wiki/features/plugins-hooks.md).
  - Includes: `plugin-archive`, `plugin-download`, `plugin-git-clone`, `plugin-git-command`, `plugin-git-pinning`, `plugin-network-guard`.

## Other adapters, stores and state files

- **others** (49 files). Everything else: atomic files, logger, state files, OTLP sink, mailbox files, SSH read, schedule store and the remaining adapters.
  - Most imported: `output-logger.ts`, `backend-runtime-transport.ts`, `schedule-store.ts`. Imported by files in: services 58, infrastructure 26, extension 3, headless 2.
  - Tests: 60 (unit 57, helpers 1, integration 1). Feature pages: [failure-reports](../docs/wiki/features/failure-reports.md), [file-creation](../docs/wiki/features/file-creation.md), [follow-agent-and-keep-awake](../docs/wiki/features/follow-agent-and-keep-awake.md), [media-creation](../docs/wiki/features/media-creation.md) +5.
  - Includes: `after-edit`, `agent-import-*` (2), `agent-terminal`, `atomic-file`, `backend-runtime-*`, `claw-logger`, `cross-window-*` (3), `desktop-driver-*`, `deterministic-evidence-*`, `development-service-*`, `diagnostic-report-*`, `editor-readers-*`, `file-creation-*`, `followed-file-*`, `installation-key`, `keep-awake-*`, `media-creation-*`, `native-elevation-*`, `notebook-path-*`, `opt-in-*`, `otlp-observability-*`, `otlp-post`, `output-logger`, `plan-document-*`, `presence-lease-*`, `protected-path-*`, `review-problems-*`, `runtime-run-*`, `safe-runtime-*`, `schedule-store`, `ssh-read-*` (3), `windows-elevation-*`.

## Infrastructure subfolders

- **`infrastructure/mcp/`** (16 files). MCP client, stdio and HTTP transports, pinned fetch, OAuth endpoint guard and masked transport.
  - Most imported: `mcp-oauth-response.ts`, `mcp-connection-factory.ts`, `mcp-launch-description.ts`. Imported by files in: services 11, sdk 4, headless 2.
  - Tests: 9 (unit 9). Feature pages: [mcp](../docs/wiki/features/mcp.md).
  - Includes: `mcp-client`, `mcp-connection-factory`, `mcp-credential-connection`, `mcp-credential-errors`, `mcp-http-transport`, `mcp-launch-description`, `mcp-masked-transport`, `mcp-oauth-endpoint-guard`, `mcp-oauth-response`, `mcp-pending-requests`, `mcp-pinned-fetch`, `mcp-stdio-transport`, `mcp-transport`.

## Review when

A module family is added, renamed or removed, a layer rule in `eslint.config.mjs` changes, or a row's file count is
off by more than a handful. Counts were taken from the tree at version 1.148.0. Last verified: 2026-12-24.
