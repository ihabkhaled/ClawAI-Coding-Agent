# Module map: core

> Every module family in `src/core/` and its subfolders: pure rules, schemas, policies and parsers.

This page covers `src/core/` (681 files at the top level plus 145 in seven subfolders). `core` is pure logic: it never imports `vscode` (a lint rule), and its only
imports upward are types from `backend` (10 files) and `services` (`otlp-export.ts` and `run-telemetry.ts`) and one value
import from `headless` (`headless-outcome.ts` reads `RuntimeHttpError`). Rules, schemas, state machines,
prompts, policies and parsers live here, and nearly every test of behaviour starts here. The map of all folders is
[module-map.md](module-map.md).

## How to read a row

- **Most imported** are the three files of the family that most source files outside it import (types and constants files left out). Real program entry points are in the layer table of [module-map.md](module-map.md).
- **Imported by files in** counts importing source files outside the family, by folder. It is a count of files, not of call sites.
- **Tests** counts test files that import a file of the family or are named after one of its modules, with the folder
  of each (`unit`, `integration`, `live`, `playwright`...). A family with `0` has no direct test: look at its callers.
- **Includes** lists the module names. A name ending in `-*` is a prefix and its number is how many modules share it;
  a module is one `.ts` file plus its `.types.ts`, `.constants.ts` and `.schema.ts` neighbours.
- A row is a responsibility, not a package: the same folder holds all of them, and a module belongs to the first row
  whose pattern matches its name. If a module sits in a row that does not fit, say so in the change that moves it.

## Security, policy and permissions

- **permissions and policy** (36 files). Permission modes, policy v2, organization ceiling and floor, approvals and the auto-review gate.
  - Most imported: `workspace-path-policy.ts`, `workspace-containment.ts`, `approval-broker.ts`. Imported by files in: services 88, core 44, sdk 33, infrastructure 22.
  - Tests: 52 (unit 49, helpers 2, live 1). Feature pages: [permission-modes-approvals](../docs/wiki/features/permission-modes-approvals.md), [reviewed-auto-mode](../docs/wiki/features/reviewed-auto-mode.md), [sandbox-redaction-secrets](../docs/wiki/features/sandbox-redaction-secrets.md), [workspace-worktrees](../docs/wiki/features/workspace-worktrees.md).
  - Includes: `approval-broker`, `approval-card`, `auto-review-*` (5), `elevation-contract`, `enterprise-policy`, `folder-choices`, `opt-in-*`, `organization-permission-*`, `organization-trust`, `permission-policy`, `policy-grants`, `policy-rule-*`, `policy-v2`, `run-approval-*`, `sandbox-capability`, `time-limited`, `workspace-approval-*`, `workspace-containment`, `workspace-file-*`, `workspace-mutation-*`, `workspace-path-*`, `workspace-scope`.
- **protected, private and secret data** (34 files). Protected paths, private files, secret formats and scans, redaction, zero retention and copyright markup.
  - Most imported: `redaction.ts`, `external-text.ts`, `zero-retention-posture.ts`. Imported by files in: core 90, services 60, sdk 58, infrastructure 26.
  - Tests: 43 (unit 39, live 2, integration 2). Feature pages: [plugins-hooks](../docs/wiki/features/plugins-hooks.md), [private-files](../docs/wiki/features/private-files.md), [protected-paths](../docs/wiki/features/protected-paths.md), [sandbox-redaction-secrets](../docs/wiki/features/sandbox-redaction-secrets.md) +3.
  - Includes: `copyright`, `copyright-markup`, `external-output-*`, `external-text`, `inherited-environment`, `job-secrets`, `private-address`, `private-files-*` (3), `protected-paths-*` (4), `redaction`, `redaction-linear`, `secret-key-*`, `staged-secret-*`, `zero-retention-*` (3).
- **process, path, network and git guards** (43 files). Command tokenizer and sandbox, git hardening, executable lookup, network and path guards, process termination.
  - Most imported: `command-spec.ts`, `path-inside.ts`, `exclude-glob.ts`. Imported by files in: services 46, infrastructure 37, sdk 36, core 27.
  - Tests: 52 (unit 51, playwright 1). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [plugins-hooks](../docs/wiki/features/plugins-hooks.md), [sandbox-redaction-secrets](../docs/wiki/features/sandbox-redaction-secrets.md), [scheduler-routines-cloud-runners](../docs/wiki/features/scheduler-routines-cloud-runners.md) +3.
  - Includes: `bounded-output`, `command-context`, `command-sandbox-*` (3), `command-spec`, `command-tokenizer`, `command-yield`, `database-statement-*`, `exclude-glob`, `executable-candidates`, `executable-lookup-*` (2), `git-bypass`, `git-failure`, `git-hardening`, `git-operation`, `glob-match`, `loopback-authorization`, `network-address`, `path-inside`, `process-termination`, `process-tool`, `remote-command-*`, `runner-prompt-*`, `vscode-authorization`, `wildcard-matcher`.

## Context, prompts and conversations

- **context and prompts** (79 files). Context collection, budgets and envelope, prompt composition, scoped rules, compaction, search and symbols.
  - Most imported: `trim-characters.ts`, `context-mode.ts`, `context-collector.ts`. Imported by files in: services 112, core 36, sdk 31, webview 20.
  - Tests: 55 (unit 54, helpers 1). Feature pages: [chat-and-streaming](../docs/wiki/features/chat-and-streaming.md), [context-and-clawai-folder](../docs/wiki/features/context-and-clawai-folder.md), [context-meter](../docs/wiki/features/context-meter.md), [explain-symbol-and-code-map](../docs/wiki/features/explain-symbol-and-code-map.md) +8.
  - Includes: `attachment-drop`, `attachment-preparation`, `code-block-*`, `code-excerpt`, `code-map-*` (2), `compaction-trigger-*` (2), `compare-lane-*`, `compare-verdict`, `context-budget`, `context-collector`, `context-compaction`, `context-defaults`, `context-envelope`, `context-freshness`, `context-meter-*` (2), `context-mode`, `context-prompt`, `conversation-excerpt`, `effort-mode`, `empty-context`, `fast-mode`, `file-range-*`, `memory-file-*`, `mention-match`, `model-vision`, `output-style`, `prompt-composition`, `prompt-improvement`, `reasoning-visibility`, `research-mode`, `scoped-rule-*` (3), `speed-mode`, `symbol-explanation`, `trim-characters`, `typed-text`, `voice-dictation`, `workspace-diagnostics`, `workspace-intelligence-*`, `workspace-search-*`, `workspace-symbols`.
- **conversations, sessions and threads** (70 files). Chat session state, thread lists and titles, bookmarks, navigation, branches, rewind, handoff and answer rendering data.
  - Most imported: `chat-attachment.ts`, `conversation-rewind.ts`, `session-vault.ts`. Imported by files in: services 100, core 19, infrastructure 18, webview 12.
  - Tests: 76 (unit 63, integration 10, playwright 1). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md), [chat-and-streaming](../docs/wiki/features/chat-and-streaming.md), [chat-navigation](../docs/wiki/features/chat-navigation.md) +9.
  - Includes: `agent-mailbox`, `answer-rich-*` (2), `applied-feed`, `chat-attachment`, `chat-bookmarks`, `chat-navigation-*` (2), `chat-session-*` (2), `closed-session-*`, `conversation-branch`, `conversation-end`, `conversation-rewind`, `cross-window-*`, `debug-mode-*`, `debug-probes`, `debug-state`, `generation-queue`, `generation-thread-*`, `interactive-invocation`, `interview-command`, `next-prompt`, `session-handoff`, `session-lock`, `session-recap`, `session-vault`, `session-worktree`, `side-question`, `status-line`, `thread-group`, `thread-list`, `thread-source`, `thread-title`, `transcript-export`, `turn-navigation`, `user-notification`, `user-question`, `view-density`, `window-handoff`.

## Agents, runs and goals

- **agents, runs and goals** (105 files). Agent board and tasks, run journal, goal loop, flagship stages, spec documents, sub-agents and tool outcomes.
  - Most imported: `findings.ts`, `multi-agent-dag.ts`, `headless-outcome.ts`. Imported by files in: services 170, infrastructure 57, core 44, sdk 32.
  - Tests: 118 (unit 111, helpers 5, live 1). Feature pages: [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md), [agents-overview](../docs/wiki/features/agents-overview.md), [code-review](../docs/wiki/features/code-review.md), [edits-review-undo](../docs/wiki/features/edits-review-undo.md) +9.
  - Includes: `agent-attention`, `agent-board`, `agent-mode`, `agent-run`, `agent-tasks`, `agents-overview-*` (2), `artifact-publication`, `change-order-*` (3), `delivered-artifact`, `durable-run-*`, `evidence-bundle`, `failure-location`, `file-agent`, `file-transaction-*` (3), `findings`, `flagship-acceptance`, `flagship-admission`, `flagship-delivery`, `flagship-stage-*` (2), `flagship-strategy`, `goal-check`, `goal-loop`, `goal-mode-*` (2), `goal-spend`, `headless-outcome`, `implementation-plan`, `model-team-*` (4), `monitor-condition`, `multi-agent-*`, `plan-comment`, `plan-revision`, `quality-graph`, `repetition-guard`, `repository-skill`, `resume-readiness`, `run-boundary`, `run-goal`, `run-journal-*`, `run-telemetry`, `spec-document`, `spec-issue`, `spec-prompts`, `spec-tasks`, `sub-agent-*` (2), `tool-activity`, `tool-outcome`.

## Edits, review and git

- **edits, hunks and git** (54 files). Edit plans and hunks, review targets and problems, checkpoints, merge conflicts, inline completion and commit messages.
  - Most imported: `edit-plan.ts`, `file-creation.ts`, `after-edit-checks.ts`. Imported by files in: services 106, infrastructure 24, core 7, backend 5.
  - Tests: 47 (unit 46, helpers 1). Feature pages: [after-edit-checks](../docs/wiki/features/after-edit-checks.md), [code-review](../docs/wiki/features/code-review.md), [commit-message](../docs/wiki/features/commit-message.md), [editor-readers](../docs/wiki/features/editor-readers.md) +5.
  - Includes: `after-edit-*` (2), `autosave-policy`, `checkpoint`, `code-review`, `commit-message`, `edit-hunks`, `edit-plan`, `edit-review`, `editor-readers-*` (2), `file-creation-*` (2), `fix-with-*`, `followed-file`, `inline-completion-*` (5), `keep-awake`, `merge-conflict-*` (3), `preview-edits`, `review-diff`, `review-problems`, `review-repo-*`, `review-target`.

## Pull requests, CI and repositories

- **pull requests, CI and repositories** (32 files). Pull-request diff, text, readiness and review; CI watch; repository identity; worktree setup.
  - Most imported: `pull-request.ts`, `worktree-setup.ts`, `ci-watch.ts`. Imported by files in: services 59, infrastructure 18, sdk 10, core 3.
  - Tests: 18 (unit 18). Feature pages: [ci-watch](../docs/wiki/features/ci-watch.md), [code-review](../docs/wiki/features/code-review.md), [comment-requests](../docs/wiki/features/comment-requests.md), [pull-request-review](../docs/wiki/features/pull-request-review.md) +2.
  - Includes: `ci-watch`, `comment-request`, `dependency-audit`, `pull-request`, `pull-request-actions`, `pull-request-diff`, `pull-request-readiness`, `pull-request-review`, `pull-request-text`, `repository-identity`, `repository-ref`, `sarif`, `worktree-setup`.

## Browser, desktop, terminal and web

- **browser and web** (58 files). Browser engine and operations, web research and crawl, SSH reads, desktop screen gate, terminal output, notebooks and containers.
  - Most imported: `browser-operation.ts`, `terminal-output.ts`, `container-operation.ts`. Imported by files in: services 70, infrastructure 50, sdk 23, core 4.
  - Tests: 36 (unit 34, integration 1, helpers 1). Feature pages: [desktop-screen](../docs/wiki/features/desktop-screen.md), [notebooks](../docs/wiki/features/notebooks.md), [terminal](../docs/wiki/features/terminal.md), [tool-browser](../docs/wiki/features/tool-browser.md) +2.
  - Includes: `browser-device`, `browser-engine`, `browser-evidence-*`, `browser-operation`, `browser-origins`, `browser-reference`, `container-operation`, `desktop-container`, `desktop-refusal`, `desktop-screen-*` (9), `desktop-screenshot`, `development-service`, `notebook-document`, `notebook-execution`, `ssh-read-*` (3), `terminal-codes`, `terminal-line-*`, `terminal-output`, `terminal-reference`, `terminal-run-*`, `web-crawl`, `web-page-*`, `web-research-*` (2).

## Plugins, MCP, skills and workflows

- **plugins, skills and workflows** (43 files). Plugin manifest, signatures and marketplace policy, skills, slash commands, lifecycle hooks and workflow templates.
  - Most imported: `plugin-failure.ts`, `workflow-template.ts`, `saved-workflow.ts`. Imported by files in: services 80, infrastructure 20, views 5, headless 3.
  - Tests: 38 (unit 38). Feature pages: [channels-mobile-pairing](../docs/wiki/features/channels-mobile-pairing.md), [knowledge-notes-memory](../docs/wiki/features/knowledge-notes-memory.md), [plugins-hooks](../docs/wiki/features/plugins-hooks.md), [slash-commands](../docs/wiki/features/slash-commands.md).
  - Includes: `built-in-*` (2), `lifecycle-hook-*` (5), `onboarding-checklist`, `plugin-agents`, `plugin-failure`, `plugin-git-*`, `plugin-hook-*`, `plugin-manifest`, `plugin-marketplace-*` (2), `plugin-mcp`, `plugin-path`, `plugin-signature-*` (2), `saved-workflow-*` (2), `skill-definition`, `slack-notification`, `slash-command`, `workflow-template`.

## Remote, channels and scheduling

- **remote, channels and scheduling** (35 files). Remote jobs, channel inbox, cron and scheduled tasks, pairing panel and QR code, deep links.
  - Most imported: `cloud-session-command.ts`, `presence-heartbeat.ts`, `connection-default-migration.ts`. Imported by files in: services 20, infrastructure 7, sdk 4, backend 2.
  - Tests: 19 (unit 19). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [channels-mobile-pairing](../docs/wiki/features/channels-mobile-pairing.md), [scheduler-routines-cloud-runners](../docs/wiki/features/scheduler-routines-cloud-runners.md), [webview-views-commands](../docs/wiki/features/webview-views-commands.md) +1.
  - Includes: `channel-inbox`, `channel-message-*`, `cloud-session-*`, `connection-default-*`, `cron-expression`, `deep-link`, `pairing-panel-*` (2), `presence-heartbeat`, `qr-code`, `qr-codewords`, `qr-layout`, `qr-mask`, `qr-reed-*`, `qr-svg`, `remote-job`, `routine`, `runner-workspace-*`, `scheduled-task-*` (2).

## Account, models, billing and usage

- **account, models, usage and billing** (43 files). Token expiry, account epoch, model catalog and switching, usage reports, provider circuit and retry classification.
  - Most imported: `extension-state.ts`, `configuration.ts`, `model-catalog.ts`. Imported by files in: services 134, core 23, backend 19, headless 17.
  - Tests: 65 (unit 62, helpers 1, integration 1). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [billing-usage-receipts](../docs/wiki/features/billing-usage-receipts.md), [daily-report](../docs/wiki/features/daily-report.md), [long-sessions-recovery](../docs/wiki/features/long-sessions-recovery.md) +3.
  - Includes: `access-token-*`, `account-epoch`, `account-usage`, `advisor`, `backend-error-*`, `billing-link`, `configuration`, `daily-allowance`, `daily-report-*` (2), `extension-state`, `fallback-model-*`, `limit-refusal`, `model-access-*`, `model-catalog`, `model-json`, `model-switch`, `model-tools`, `password-change`, `provider-circuit`, `provider-retry`, `retry-after`, `retry-classifier`, `token-telemetry`, `usage-attribution`, `usage-report`.

## Files, media, diagrams and documents

- **diagrams, documents and media** (33 files). Diagram parsers and drawing, TeX math, document read format, image and media creation, code page HTML.
  - Most imported: `media-creation.ts`, `diagram-drawing.ts`, `document-read-format.ts`. Imported by files in: core 25, services 19, sdk 14, infrastructure 12.
  - Tests: 23 (unit 21, helpers 1, vscode-e2e 1). Feature pages: [explain-symbol-and-code-map](../docs/wiki/features/explain-symbol-and-code-map.md), [tool-file](../docs/wiki/features/tool-file.md), [vision-attachments-media](../docs/wiki/features/vision-attachments-media.md).
  - Includes: `code-page-*` (3), `diagram`, `diagram-drawing`, `diagram-flowchart-*` (3), `diagram-sequence-*` (2), `document-read-*`, `image-metadata`, `media-creation-*` (3), `panel-commands`, `panel-placement`, `pdf-page-*`, `tex-math-*` (2).

## Diagnostics and telemetry

- **diagnostics and telemetry** (16 files). Diagnostic report events and signals, OTLP export, telemetry headers and metrics.
  - Most imported: `sse-decoder.ts`, `diagnostic-report-local-endings.ts`, `otlp-export.ts`. Imported by files in: services 17, infrastructure 9.
  - Tests: 10 (unit 10). Feature pages: [chat-and-streaming](../docs/wiki/features/chat-and-streaming.md), [failure-reports](../docs/wiki/features/failure-reports.md), [telemetry-diagnostics-feedback](../docs/wiki/features/telemetry-diagnostics-feedback.md).
  - Includes: `diagnostic-report`, `diagnostic-report-event`, `diagnostic-report-local-endings`, `diagnostic-report-signals`, `diagnostic-report-tracker`, `otlp-export`, `otlp-metrics`, `sse-decoder`, `telemetry-headers`.

## Core subfolders

- **`core/runtime/`** (58 files). Pure Runtime V2 protocol: events, reducer, run state, budgets, tool contracts, stream idle and resume. New files here must also be listed in `vitest.config.ts` coverage include.
  - Most imported: `runtime-tool-contracts.ts`, `runtime-tool-input-schemas.ts`, `capability-manifest.ts`. Imported by files in: infrastructure 102, services 96, core 30, backend 7.
  - Tests: 176 (unit 168, helpers 4, live 2). Feature pages: [billing-usage-receipts](../docs/wiki/features/billing-usage-receipts.md), [editor-readers](../docs/wiki/features/editor-readers.md), [runtime-v2-runs](../docs/wiki/features/runtime-v2-runs.md), [task-plan-goals-flagship](../docs/wiki/features/task-plan-goals-flagship.md).
  - Includes: `capability-manifest`, `external-output-*`, `flagship-stage-*`, `runtime-chat-*`, `runtime-deferred-*`, `runtime-event-*` (7), `runtime-executable-*`, `runtime-invocation-*`, `runtime-json-*`, `runtime-negotiation`, `runtime-no-*`, `runtime-operation-*`, `runtime-protocol`, `runtime-read-*`, `runtime-repetition`, `runtime-result-*`, `runtime-resumed-*`, `runtime-run-*` (5), `runtime-steering-*`, `runtime-stream-*` (2), `runtime-terminal-*`, `runtime-tool-*` (5).
- **`core/mcp/`** (21 files). MCP protocol, server policy, OAuth discovery and registration, credentials, fingerprints and launch rules.
  - Most imported: `mcp-config.ts`, `mcp-credential.ts`, `json-rpc.ts`. Imported by files in: services 64, infrastructure 35, core 11, sdk 9.
  - Tests: 30 (unit 28, helpers 1, live 1). Feature pages: [mcp](../docs/wiki/features/mcp.md).
  - Includes: `json-rpc`, `mcp`, `mcp-config`, `mcp-credential-*` (2), `mcp-fingerprint`, `mcp-launch`, `mcp-oauth-*` (4), `mcp-policy-*`, `mcp-protocol`, `mcp-server-*`, `mcp-tool-*`.
- **`core/platforms/`** (6 files). Platform match and server definitions.
  - Most imported: `platform-catalog.ts`, `platform-server.ts`, `platform-match.ts`. Imported by files in: core 27, services 20.
  - Tests: 12 (unit 12).
  - Includes: `platform-catalog`, `platform-match`, `platform-server`.
- **`core/platforms/catalog/`** (26 files). The data catalog of connectable platforms (cloud, data, design, documents, quality, work) and OAuth endpoints.
  - Most imported: `cloud-platforms.ts`, `data-platforms.ts`, `design-platforms.ts`. Imported by files in: core 6.
  - Tests: 5 (unit 5). Feature pages: [platforms-cloud](../docs/wiki/features/platforms-cloud.md).
  - Includes: `cloud-platforms-*` (4), `data-platforms-*` (5), `design-platforms-*` (4), `documents-platforms-*` (4), `oauth-endpoints`, `quality-platforms-*` (4), `work-platforms-*` (3).
- **`core/platforms/workflows/`** (7 files). Platform workflow recipes, slots and prompts.
  - Most imported: `platform-workflow-prompt.ts`, `platform-workflow-recipes.ts`, `platform-workflow-slots.ts`. Imported by files in: services 7.
  - Tests: 1 (unit 1).
  - Includes: `platform-workflow`, `platform-workflow-prompt`, `platform-workflow-recipes`, `platform-workflow-recipes-build`, `platform-workflow-recipes-plan`, `platform-workflow-slots`.
- **`core/diagrams/`** (22 files). Diagram model, layout, Mermaid reading and writers for drawio, excalidraw, SVG and text.
  - Most imported: `diagram-request.ts`, `diagram-prompt.ts`, `diagram-escape.ts`. Imported by files in: services 12, core 6, infrastructure 2, sdk 2.
  - Tests: 6 (unit 5, helpers 1). Feature pages: [diagram-files](../docs/wiki/features/diagram-files.md).
  - Includes: `diagram-escape`, `diagram-export`, `diagram-layers`, `diagram-layout`, `diagram-mermaid-reader`, `diagram-model`, `diagram-prompt`, `diagram-request`, `diagram-sources`, `diagram-tool`, `diagram-write-drawio`, `diagram-write-excalidraw`, `diagram-write-svg`, `diagram-write-text`.
- **`core/agent-import/`** (5 files). Reading and converting other agents' files (commands, MCP, text) for import.
  - Most imported: `agent-import-convert.ts`, `agent-import-mcp.ts`, `agent-import-text.ts`. Imported by files in: infrastructure 4, services 3, headless 2.
  - Tests: 2 (unit 2).
  - Includes: `agent-import`, `agent-import-convert`, `agent-import-mcp`, `agent-import-text`.

## Review when

A module family is added, renamed or removed, a layer rule in `eslint.config.mjs` changes, or a row's file count is
off by more than a handful. Counts were taken from the tree at version 1.148.0. Last verified: 2026-12-24.
