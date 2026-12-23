# Module map: services

> Every module family in `src/services/`, grouped by responsibility, with its entry files, callers and tests.

This page covers `src/services/` (557 files at the top level, 50 in `features/`). Services are the application layer:
they hold state, call `core` for rules, `infrastructure` for the editor and tools, and `backend` for HTTP, and they
register the commands, views and tools the extension contributes. The map of all folders is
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

## Activation, wiring and settings

- **register-*** (18 files). One file per command group, code action, code lens or view: registers the commands `package.json` contributes.
  - Most imported: `register-account-presence.ts`, `register-chat-participant.ts`, `register-chat-view-placement-commands.ts`. Imported by files in: extension 8, services 4.
  - Tests: 4 (unit 4). Feature pages: [edits-review-undo](../docs/wiki/features/edits-review-undo.md), [plugins-hooks](../docs/wiki/features/plugins-hooks.md).
  - Includes: `register-account-presence`, `register-chat-participant`, `register-chat-view-placement-commands`, `register-code-actions`, `register-code-lens`, `register-connected-commands`, `register-core-commands`, `register-merge-conflict-command`, `register-plugin-commands`, `register-plugin-tree`, `register-reopen-closed-chat-command`, `register-review-my-changes`.
- **features host and `features/*`** (4 files). The feature host. Each `features/<name>-feature.ts` wires one product feature when its setting is on (list below).
  - Most imported: `feature-settings.ts`, `feature-turn-on.ts`, `register-features.ts`. Imported by files in: services 96, infrastructure 1, extension 1.
  - Tests: 37 (unit 37).
  - Includes: `feature-host`, `feature-settings`, `feature-turn-on`, `register-features`.
- **integration wiring and shared command helpers** (19 files). Integration coordinator, small shared command helpers, progress and failure notices.
  - Most imported: `command-failure-notice.ts`, `integration-coordinator-service.ts`, `lifecycle-announce.ts`. Imported by files in: services 42, extension 4, infrastructure 1.
  - Tests: 9 (unit 9).
  - Includes: `automation-commands`, `built-in-*`, `cancellable-progress`, `chat-view-*`, `clawai-initializer`, `command-failure-*`, `composer-reference-*`, `drop-uris-*`, `fast-mode-*`, `integration-commands`, `integration-coordinator-*`, `integration-registration`, `lifecycle-announce`, `open-in-*` (2), `panel-command-*`.
- **settings** (3 files). `ConfigurationService`: the only reader of `clawAI.*` settings (user and workspace values under the organization ceiling).
  - Most imported: `configuration-service.ts`. Imported by files in: services 27, extension 3, infrastructure 1.
  - Tests: 20 (unit 19, helpers 1).
  - Includes: `configuration-service`.
- **workspace scope, trust and context** (28 files). Which folders the agent may use, project policy, workspace context, freshness, project memory and scoped rules.
  - Most imported: `workspace-scope-service.ts`, `workspace-intelligence-service.ts`, `workspace-context-service.ts`. Imported by files in: services 38, infrastructure 7, extension 6.
  - Tests: 16 (unit 16). Feature pages: [context-and-clawai-folder](../docs/wiki/features/context-and-clawai-folder.md), [scoped-rules](../docs/wiki/features/scoped-rules.md).
  - Includes: `context-freshness-*` (2), `external-output-*`, `external-text-*`, `folder-choice-*`, `global-context-*`, `project-memory-*` (4), `project-policy-*`, `scoped-rules-*` (2), `workspace-context-*`, `workspace-intelligence-*`, `workspace-lifecycle-*`, `workspace-plugins`, `workspace-repository-*`, `workspace-scope-*`, `workspace-skill-*`.

## Account, backend access and usage

- **connections and sign-in** (24 files). ClawAI account connection, device pairing, deep links, server readiness and presence heartbeat.
  - Most imported: `password-change-notice.ts`, `server-readiness-service.ts`, `browser-authorization-service.ts`. Imported by files in: services 15, extension 2, infrastructure 2.
  - Tests: 13 (unit 13). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [channels-mobile-pairing](../docs/wiki/features/channels-mobile-pairing.md), [clawai-connections](../docs/wiki/features/clawai-connections.md), [password-change-and-plugin-schemas](../docs/wiki/features/password-change-and-plugin-schemas.md) +1.
  - Includes: `browser-authorization-*`, `clawai-connections-*` (6), `connection-default-*`, `deep-link-*`, `device-pairing-*`, `outdated-server-*`, `pairing-qr-*`, `password-change-*`, `presence-heartbeat-*`, `server-readiness-*`.
- **models, usage and limits** (20 files). Model list, usage meter, daily allowance, limit-refusal notices, admission and zero-retention.
  - Most imported: `daily-allowance.ts`, `limit-refusal-notice.ts`, `model-service.ts`. Imported by files in: services 20, views 1, webview 1, extension 1.
  - Tests: 14 (unit 14). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [billing-usage-receipts](../docs/wiki/features/billing-usage-receipts.md), [fix-with-clawai](../docs/wiki/features/fix-with-clawai.md), [models-routing-compare](../docs/wiki/features/models-routing-compare.md) +2.
  - Includes: `account-usage-*`, `daily-allowance`, `limit-refusal-*`, `model-helper`, `model-service`, `request-admission-*`, `show-usage-*` (4), `telemetry-header-*`, `telemetry-headers-*`, `usage-refresher`, `zero-retention-*` (2).
- **backend ports for tools** (8 files). Adapters that give the tool layer a typed port onto `src/backend` clients (advisor, artifacts, file and media creation, PDF text, remote jobs, web research).
  - Most imported: `backend-advisor.ts`, `backend-file-creation.ts`, `backend-media-creation.ts`. Imported by files in: services 4.
  - Tests: 3 (unit 3).
  - Includes: `backend-advisor`, `backend-artifact-publisher`, `backend-file-creation`, `backend-media-creation`, `backend-pdf-text`, `backend-remote-jobs`, `backend-tool-ports`, `backend-web-research`.

## Chat and conversations

- **chat service and participant** (31 files). The chat service and participant, prompt execution, attachments, mentions, slash commands, skills catalog and model compare.
  - Most imported: `chat-service.ts`, `attachment-request-service.ts`, `output-style-catalog.ts`. Imported by files in: services 37, extension 2, infrastructure 2, webview 1.
  - Tests: 27 (unit 27). Feature pages: [chat-and-streaming](../docs/wiki/features/chat-and-streaming.md), [context-and-clawai-folder](../docs/wiki/features/context-and-clawai-folder.md), [explain-symbol-and-code-map](../docs/wiki/features/explain-symbol-and-code-map.md), [knowledge-notes-memory](../docs/wiki/features/knowledge-notes-memory.md) +5.
  - Includes: `attachment-request-*`, `attachment-upload-*`, `chat-bookmark-*`, `chat-participant-*`, `chat-service`, `code-block-*`, `compare-models-*`, `compare-stream-*`, `dictation-fallback-*`, `mention-suggestion-*` (2), `output-style-*`, `plugin-skill-*`, `prompt-execution-*`, `select-output-*` (2), `skill-catalog-*` (2), `skill-expansion`, `slash-command-*`, `streamed-answer`, `studio-request`, `symbol-evidence-*`, `tool-result-*`.
- **conversations and sessions** (35 files). Conversation state, compaction, rewind, branches, side questions, sessions, thread groups and transcript export.
  - Most imported: `conversation-session-service.ts`, `session-control-service.ts`, `conversation-compaction.ts`. Imported by files in: services 42, extension 2.
  - Tests: 21 (unit 21). Feature pages: [long-sessions-recovery](../docs/wiki/features/long-sessions-recovery.md), [next-prompt-and-side-question](../docs/wiki/features/next-prompt-and-side-question.md), [permission-modes-approvals](../docs/wiki/features/permission-modes-approvals.md), [plan-comments](../docs/wiki/features/plan-comments.md).
  - Includes: `auto-compaction-*`, `compact-conversation-*` (2), `conversation-branch-*`, `conversation-compaction`, `conversation-end-*`, `conversation-pin`, `conversation-rewind-*`, `conversation-session-*`, `group-conversation-*` (2), `next-prompt-*`, `plan-conversation`, `resume-conversation-*`, `run-scoped-*`, `search-run-*`, `session-control-*` (2), `session-followup`, `session-handoff`, `session-recap-*`, `side-answer-*`, `side-question-*` (3), `thread-group-*`, `thread-organization-*` (2), `transcript-export-*`.

## Agent runs (runtime v2)

- **runtime studio and run service** (62 files). The Runtime V2 run: run service, tool dispatcher and router, recovery, approvals, studio registrations, stage adapter, journal tracker and the editor host binding.
  - Most imported: `runtime-tool-dispatcher.ts`, `vscode-runtime-studio.ts`, `runtime-tool-router.ts`. Imported by files in: infrastructure 52, services 32, extension 2.
  - Tests: 91 (unit 86, helpers 4, integration 1). Feature pages: [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md), [knowledge-notes-memory](../docs/wiki/features/knowledge-notes-memory.md), [long-sessions-recovery](../docs/wiki/features/long-sessions-recovery.md), [models-routing-compare](../docs/wiki/features/models-routing-compare.md) +3.
  - Includes: `runtime-after-*`, `runtime-approval-*` (2), `runtime-auto-*`, `runtime-chat`, `runtime-event-*`, `runtime-explicit-*`, `runtime-failure-*`, `runtime-flagship-*` (3), `runtime-journal-*`, `runtime-policy-*` (3), `runtime-protocol-*`, `runtime-recovery-*` (2), `runtime-run-*` (2), `runtime-startup-*`, `runtime-steering-*`, `runtime-studio-*` (17), `runtime-sub-*`, `runtime-tool-*` (4), `runtime-ui-*`, `vscode-runtime-*` (4).
- **agent runs and guards** (39 files). Run lifecycle, scheduling, file leases and transactions, execution targets, elevation and delivery of flagship results.
  - Most imported: `file-transaction-service.ts`, `run-journal-service.ts`, `findings-service.ts`. Imported by files in: services 76, infrastructure 20.
  - Tests: 58 (unit 58). Feature pages: [accounts-and-sign-in](../docs/wiki/features/accounts-and-sign-in.md), [after-edit-checks](../docs/wiki/features/after-edit-checks.md), [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md), [code-review](../docs/wiki/features/code-review.md) +7.
  - Includes: `agent-connection-*`, `agent-context-*`, `agent-data-*`, `agent-execution-*`, `agent-run-*` (3), `agent-task-*`, `agent-workflow-*`, `agent-worktree-*`, `artifact-delivery-*`, `checked-files`, `elevation-broker-*`, `evidence-bundle-*`, `execution-target-*`, `file-agent-*`, `file-lease-*`, `file-transaction-*` (2), `findings-service`, `flagship-delivery-*`, `generation-scheduler`, `open-fix-*`, `read-only-*`, `rejected-change-*`, `reviewed-auto-*` (3), `run-change-*`, `run-journal-*`, `run-lifecycle-*`, `run-queued-*`, `small-patch-*`, `target-aware-*`.

## Agents, sub-agents, teams and goals

- **agent coordination and sub-agents** (59 files). The agent coordinator, the agents overview, sub-agents, model team, goal mode, plan mode and specifications.
  - Most imported: `sub-agent-coordinator-service.ts`, `agent-coordinator-prompts.ts`, `agent-coordinator.ts`. Imported by files in: services 57, infrastructure 3, views 2, extension 1.
  - Tests: 27 (unit 27). Feature pages: [agent-team-orchestration](../docs/wiki/features/agent-team-orchestration.md), [agents-overview](../docs/wiki/features/agents-overview.md), [chat-and-streaming](../docs/wiki/features/chat-and-streaming.md), [goal-mode](../docs/wiki/features/goal-mode.md) +4.
  - Includes: `agent-coordinator-*` (8), `agents-overview-*` (2), `goal-mode-*` (7), `hooked-sub-*`, `interview-plan-*`, `model-team-*` (9), `plan-execution-*`, `plan-review-*`, `spec-agent`, `spec-approvals`, `spec-commands`, `spec-files`, `spec-issue-*`, `spec-messages`, `spec-service`, `sub-agent-*` (6).

## File edits, review and undo

- **safe edit, review and undo** (59 files). Applying edits safely, reviewing and undoing them, inline completion, fix-with-ClawAI, merge conflicts, debug mode and follow-agent.
  - Most imported: `safe-edit-service.ts`, `merge-conflict-service.ts`, `review-my-changes-service.ts`. Imported by files in: services 60, infrastructure 5, views 1.
  - Tests: 37 (unit 37). Feature pages: [after-edit-checks](../docs/wiki/features/after-edit-checks.md), [code-review](../docs/wiki/features/code-review.md), [comment-requests](../docs/wiki/features/comment-requests.md), [editor-readers](../docs/wiki/features/editor-readers.md) +6.
  - Includes: `after-edit-*`, `checkpoint-command`, `checkpoint-store`, `code-map-*`, `comment-request-*` (2), `debug-mode-*` (5), `editor-readers-*`, `fix-with-*` (3), `follow-agent-*` (2), `hunk-review-*`, `inline-completion-*` (4), `keep-awake-*`, `merge-conflict-*` (2), `plan-comment-*`, `review-all-*` (3), `review-comment-*`, `review-diff-*`, `review-finding-*`, `review-my-*` (2), `safe-edit-*` (4), `workspace-checkpoints`.

## Browser, desktop, terminal and processes

- **browser and evidence** (21 files). Browser controller, evidence recorder and store, observation upload.
  - Most imported: `browser-controller-service.ts`, `attach-browser-command.ts`, `browser-evidence-old-files.ts`. Imported by files in: services 11, infrastructure 4.
  - Tests: 13 (unit 13). Feature pages: [tool-browser](../docs/wiki/features/tool-browser.md).
  - Includes: `attach-browser`, `attach-browser-command`, `browser-controller-service`, `browser-evidence-comment`, `browser-evidence-old-files`, `browser-evidence-panel`, `browser-evidence-recorder`, `browser-evidence-store`, `browser-evidence-tap`, `browser-evidence-view-model`, `browser-observation-upload`, `browser-observation-uploader`.
- **desktop, terminal, processes and containers** (24 files). Desktop screen sessions, terminal attach, long-running processes, container engine and the command sandbox offer.
  - Most imported: `process-supervisor-service.ts`, `development-service-manager.ts`, `container-engine-service.ts`. Imported by files in: services 21, infrastructure 15.
  - Tests: 16 (unit 14, live-process 1, helpers 1). Feature pages: [desktop-screen](../docs/wiki/features/desktop-screen.md), [editor-readers](../docs/wiki/features/editor-readers.md).
  - Includes: `attach-editor-*`, `attach-session-*`, `attach-terminal-*` (2), `command-sandbox-*`, `container-engine-*`, `database-engine-*`, `database-profile-*`, `database-read-*`, `database-workbench-*`, `desktop-containers`, `desktop-screen-*` (5), `desktop-session`, `development-service-*`, `development-tool-*`, `notebook-tool`, `process-supervisor-*`.

## Git, pull requests, CI and worktrees

- **git, pull requests and CI** (22 files). Git agent service, pull-request actions, review and monitor, CI watch, commit messages and worktree setup.
  - Most imported: `git-agent-service.ts`, `pull-request-actions-service.ts`, `pull-request-command.ts`. Imported by files in: services 23, infrastructure 5.
  - Tests: 15 (unit 15). Feature pages: [ci-watch](../docs/wiki/features/ci-watch.md), [code-review](../docs/wiki/features/code-review.md), [pull-request-review](../docs/wiki/features/pull-request-review.md), [tool-git](../docs/wiki/features/tool-git.md) +3.
  - Includes: `ci-watch-service`, `ci-watch-source`, `ci-watch-wording`, `commit-message-command`, `git-agent-service`, `manage-worktrees-command`, `pull-request-actions-service`, `pull-request-command`, `pull-request-gh-runner`, `pull-request-monitor-service`, `pull-request-review-service`, `pull-request-service`, `worktree-file-setup`, `worktree-setup-command`.

## Platforms, MCP, plugins and skills

- **MCP, plugins, platforms and workflows** (38 files). MCP registration, credentials and OAuth, the plugin store and marketplace, platform connections and workflows.
  - Most imported: `workflow-service.ts`, `mcp-registration.ts`, `plugin-commands.ts`. Imported by files in: services 41, headless 4, infrastructure 3, sdk 1.
  - Tests: 30 (unit 27, helpers 3). Feature pages: [mcp](../docs/wiki/features/mcp.md), [platform-workflows](../docs/wiki/features/platform-workflows.md), [plugins-hooks](../docs/wiki/features/plugins-hooks.md).
  - Includes: `lifecycle-hook-*` (2), `mcp-credential-*` (2), `mcp-oauth-*` (4), `mcp-registration`, `mcp-server-*`, `platform-connection-*` (4), `platform-workflow-*` (4), `plugin-commands`, `plugin-failure-*`, `plugin-labels`, `plugin-marketplace-*` (3), `plugin-store`, `saved-workflow-*`, `workflow-service`.

## Remote control, channels and scheduling

- **remote, channels and scheduling** (22 files). Remote control and sessions, channel inbox, routines, scheduled tasks, runner prompts and Slack notices.
  - Most imported: `scheduled-task-service.ts`, `slack-notifier.ts`, `remote-channel-commands.ts`. Imported by files in: services 18, extension 2, infrastructure 2.
  - Tests: 14 (unit 14). Feature pages: [channels-mobile-pairing](../docs/wiki/features/channels-mobile-pairing.md), [scheduler-routines-cloud-runners](../docs/wiki/features/scheduler-routines-cloud-runners.md).
  - Includes: `channel-inbox-watcher`, `cloud-session-command`, `remote-channel-commands`, `remote-command-loop`, `remote-control-commands`, `remote-session-commands`, `routine-commands`, `runner-compliance-label`, `runner-prompt-executor`, `scheduled-task-service`, `slack-notifier`, `slack-settings-command`.

## Files, media, diagrams, notebooks and databases

- **files, media, diagrams and web research** (7 files). File and media creation messages, diagram save and subject, web research.
  - Most imported: `file-creation-approval.ts`, `diagram-save.ts`, `diagram-subject.ts`. Imported by files in: services 8, infrastructure 1.
  - Tests: 2 (unit 2).
  - Includes: `diagram-save`, `diagram-subject`, `file-creation-approval`, `file-creation-messages`, `media-creation-questions`, `media-creation-wording`, `web-research`.

## Diagnostics, telemetry and feedback

- **diagnostics and feedback** (8 files). Diagnostic reports, observability spans, OTLP sink, feedback command and the feature tour.
  - Most imported: `observability-service.ts`, `diagnostic-report-commands.ts`, `diagnostic-report-service.ts`. Imported by files in: services 9, core 2, infrastructure 2.
  - Tests: 8 (unit 8). Feature pages: [show-features](../docs/wiki/features/show-features.md), [telemetry-diagnostics-feedback](../docs/wiki/features/telemetry-diagnostics-feedback.md).
  - Includes: `diagnostic-report-commands`, `diagnostic-report-service`, `observability-service`, `otlp-sink-factory`, `send-feedback-command`, `show-features-groups`.

## Other product features

- **panels, reports and daily report** (6 files). Code page panels, panel reports, daily report labels and day picker.
  - Most imported: `code-page-panels.ts`, `daily-report-day-picker.ts`, `daily-report-labels.ts`. Imported by files in: services 7.
  - Tests: 2 (unit 2). Feature pages: [explain-symbol-and-code-map](../docs/wiki/features/explain-symbol-and-code-map.md).
  - Includes: `code-page-panels`, `daily-report-day-picker`, `daily-report-labels`, `panel-reports`.

## Feature files (`src/services/features/`)

## Activation, wiring and settings

- **`features/*-feature.ts`** (50 files). One file per product feature; `register-features.ts` calls them. Each owns the wiring of one wiki feature page.
  - Most imported: `after-edit-checks-feature.ts`, `agents-overview-feature.ts`, `answer-rich-feature.ts`. Imported by files in: services 47.
  - Tests: 46 (unit 46). Feature pages: [after-edit-checks](../docs/wiki/features/after-edit-checks.md), [chat-navigation](../docs/wiki/features/chat-navigation.md), [ci-watch](../docs/wiki/features/ci-watch.md), [context-meter](../docs/wiki/features/context-meter.md) +19.
  - Includes: `after-edit-*`, `agents-overview-*`, `answer-rich-*`, `browser-evidence-*`, `chat-navigation-*`, `ci-watch-*`, `code-map-*`, `command-sandbox-*`, `comment-requests-*`, `commit-message-*`, `context-meter-*`, `conversation-branch-*`, `daily-report-*`, `debug-mode-*`, `desktop-screen-*`, `diagnostic-reports-*`, `diagram-export-*`, `editor-readers-*`, `file-creation-*`, `fix-with-*`, `follow-agent-*`, `goal-mode-*`, `hunk-review-*` (2), `import-settings-*`, `inline-completion-*`, `keep-awake-*`, `lifecycle-events-*`, `media-creation-*`, `merge-conflicts-*`, `model-team-*`, `next-prompt-*`, `password-change-*`, `plan-comments-*`, `platform-connections-*`, `platform-workflows-*`, `project-memory-*`, `prompt-improver-*`, `pull-request-*`, `review-all-*`, `review-my-*`, `reviewed-auto-*`, `scoped-rules-*`, `show-features-*`, `slash-commands-*`, `specifications-feature`, `symbol-explainer-*`, `worktree-setup-*`.

Each file below wires one product feature. `register-features.ts` calls them, and a feature file owns that feature's
setting gate, commands and message handling. How to add one: [add-a-command-or-view](../skills/add-a-command-or-view/SKILL.md).

- `after-edit-checks-feature.ts`: [after-edit-checks](../docs/wiki/features/after-edit-checks.md)
- `agents-overview-feature.ts`: no wiki feature page cites this file
- `answer-rich-feature.ts`: no wiki feature page cites this file
- `browser-evidence-feature.ts`: no wiki feature page cites this file
- `chat-navigation-feature.ts`: [chat-navigation](../docs/wiki/features/chat-navigation.md)
- `ci-watch-feature.ts`: [ci-watch](../docs/wiki/features/ci-watch.md)
- `code-map-feature.ts`: [explain-symbol-and-code-map](../docs/wiki/features/explain-symbol-and-code-map.md)
- `command-sandbox-offer-feature.ts`: no wiki feature page cites this file
- `comment-requests-feature.ts`: no wiki feature page cites this file
- `commit-message-feature.ts`: no wiki feature page cites this file
- `context-meter-feature.ts`: [context-meter](../docs/wiki/features/context-meter.md)
- `conversation-branch-feature.ts`: [conversation-branch](../docs/wiki/features/conversation-branch.md)
- `daily-report-feature.ts`: no wiki feature page cites this file
- `debug-mode-feature.ts`: [debug-mode](../docs/wiki/features/debug-mode.md)
- `desktop-screen-feature.ts`: no wiki feature page cites this file
- `diagnostic-reports-feature.ts`: [failure-reports](../docs/wiki/features/failure-reports.md)
- `diagram-export-feature.ts`: no wiki feature page cites this file
- `editor-readers-feature.ts`: [editor-readers](../docs/wiki/features/editor-readers.md)
- `file-creation-feature.ts`: no wiki feature page cites this file
- `fix-with-clawai-feature.ts`: no wiki feature page cites this file
- `follow-agent-feature.ts`: no wiki feature page cites this file
- `goal-mode-feature.ts`: [goal-mode](../docs/wiki/features/goal-mode.md)
- `hunk-review-feature.ts`: [edits-review-undo](../docs/wiki/features/edits-review-undo.md)
- `import-settings-feature.ts`: no wiki feature page cites this file
- `inline-completion-feature.ts`: no wiki feature page cites this file
- `keep-awake-feature.ts`: no wiki feature page cites this file
- `lifecycle-events-feature.ts`: no wiki feature page cites this file
- `media-creation-feature.ts`: [media-creation](../docs/wiki/features/media-creation.md)
- `merge-conflicts-feature.ts`: no wiki feature page cites this file
- `model-team-feature.ts`: [model-team](../docs/wiki/features/model-team.md)
- `next-prompt-feature.ts`: [next-prompt-and-side-question](../docs/wiki/features/next-prompt-and-side-question.md)
- `password-change-feature.ts`: [password-change-and-plugin-schemas](../docs/wiki/features/password-change-and-plugin-schemas.md)
- `plan-comments-feature.ts`: [plan-comments](../docs/wiki/features/plan-comments.md)
- `platform-connections-feature.ts`: no wiki feature page cites this file
- `platform-workflows-feature.ts`: no wiki feature page cites this file
- `project-memory-feature.ts`: [knowledge-notes-memory](../docs/wiki/features/knowledge-notes-memory.md)
- `prompt-improver-feature.ts`: [prompt-improver](../docs/wiki/features/prompt-improver.md)
- `pull-request-review-feature.ts`: [pull-request-review](../docs/wiki/features/pull-request-review.md)
- `review-all-changes-feature.ts`: no wiki feature page cites this file
- `review-my-changes-feature.ts`: [review-my-changes](../docs/wiki/features/review-my-changes.md)
- `reviewed-auto-mode-feature.ts`: no wiki feature page cites this file
- `scoped-rules-feature.ts`: [scoped-rules](../docs/wiki/features/scoped-rules.md)
- `show-features-feature.ts`: [show-features](../docs/wiki/features/show-features.md)
- `slash-commands-feature.ts`: [slash-commands](../docs/wiki/features/slash-commands.md)
- `specifications-feature.ts`: [specs](../docs/wiki/features/specs.md)
- `symbol-explainer-feature.ts`: [explain-symbol-and-code-map](../docs/wiki/features/explain-symbol-and-code-map.md)
- `worktree-setup-feature.ts`: [worktrees-ready-to-run](../docs/wiki/features/worktrees-ready-to-run.md)

## Review when

A module family is added, renamed or removed, a layer rule in `eslint.config.mjs` changes, or a row's file count is
off by more than a handful. Counts were taken from the tree at version 1.148.0. Last verified: 2026-12-24.
