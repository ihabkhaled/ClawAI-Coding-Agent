# Code map by feature

> Which source files implement which feature. Every one of the 2229 TypeScript files under `src/` is listed under exactly one feature, by name pattern,
> with a link to the page that explains the feature. Use it to go from a feature to its code (and tests), or from a file you found to the feature it belongs to.

## What it is

- The code is layered: `src/core/` (pure rules, no editor API), `src/services/` (the editor side: commands, coordinators, feature wiring), `src/infrastructure/` (adapters to VS Code, files, processes, the network),
  `src/backend/` (clients of the ClawAI server), `src/sdk/` (the host-free tools and agent library, shared with the command line), `src/headless/` (the `clawai` command line),
  `src/views/` and `src/webview/` (side bar views, status bar and the chat panel). `media/` holds the panel's browser scripts and styles. How the layers talk: [ARCHITECTURE](../../ARCHITECTURE.md).
- A feature usually has one file of each kind: a rule file in `core`, a service in `services`, often a `services/features/<name>-feature.ts` that registers its commands, a webview extra in `webview/extras` and a script in `media/extras`.
- A pattern such as `model-team-*` means every file of that name family in the layer; `.types.ts` and `.constants.ts` files go with their module. The first matching feature wins, in the order of this page.
- Tests live in `tests/unit/` (mostly one file per module, named like the module), `tests/integration/`, `tests/playwright/` (the panel in a hidden browser), `tests/extension-host/` and `tests/vscode-e2e/` (a real editor): see [testing-lanes-live-rounds](testing-lanes-live-rounds.md).

## Counts

- Source files in `src/`: 2229. Mapped here: 2229. Unmapped: 0.
- Features in this map: 74.

## The map

| Feature                                              | Page                                                                        | Files |
| ---------------------------------------------------- | --------------------------------------------------------------------------- | ----- |
| Model team                                           | [model-team](model-team.md)                                                 | 22    |
| Reviewed auto mode                                   | [reviewed-auto-mode](reviewed-auto-mode.md)                                 | 13    |
| Protected files                                      | [protected-paths](protected-paths.md)                                       | 7     |
| Private files                                        | [private-files](private-files.md)                                           | 10    |
| Goal mode                                            | [goal-mode](goal-mode.md)                                                   | 26    |
| Create real files                                    | [file-creation](file-creation.md)                                           | 19    |
| Create images, audio and video                       | [media-creation](media-creation.md)                                         | 26    |
| Hosted pages and delivered files                     | [agent-tools-reference](agent-tools-reference.md)                           | 8     |
| Diagram files and diagrams in answers                | [diagram-files](diagram-files.md)                                           | 51    |
| Use my ClawAI connections                            | [clawai-connections](clawai-connections.md)                                 | 12    |
| Connect a platform and platform workflows            | [connect-a-platform](connect-a-platform.md)                                 | 77    |
| MCP servers                                          | [mcp](mcp.md)                                                               | 39    |
| Plugins, marketplaces and hooks                      | [plugins-hooks](plugins-hooks.md)                                           | 59    |
| Import from other agents                             | [import-from-other-agents](import-from-other-agents.md)                     | 9     |
| Debug mode                                           | [debug-mode](debug-mode.md)                                                 | 14    |
| Specs                                                | [specs](specs.md)                                                           | 20    |
| Plan comments and interview mode                     | [plan-comments](plan-comments.md)                                           | 15    |
| Task plan, plan revisions, flagship stages           | [task-plan-goals-flagship](task-plan-goals-flagship.md)                     | 27    |
| Agent team, sub-agents and orchestration             | [agent-team-orchestration](agent-team-orchestration.md)                     | 94    |
| Agents and Runs view                                 | [agents-overview](agents-overview.md)                                       | 12    |
| CI watch                                             | [ci-watch](ci-watch.md)                                                     | 8     |
| Pull request review                                  | [pull-request-review](pull-request-review.md)                               | 9     |
| Pull requests and GitHub                             | [tool-pull-requests](tool-pull-requests.md)                                 | 31    |
| Merge conflicts                                      | [merge-conflicts](merge-conflicts.md)                                       | 10    |
| Commit message                                       | [commit-message](commit-message.md)                                         | 7     |
| Fix with ClawAI                                      | [fix-with-clawai](fix-with-clawai.md)                                       | 14    |
| Inline completion                                    | [inline-completion](inline-completion.md)                                   | 12    |
| Comment requests                                     | [comment-requests](comment-requests.md)                                     | 8     |
| Follow the agent and keep awake                      | [follow-agent-and-keep-awake](follow-agent-and-keep-awake.md)               | 13    |
| Editor readers                                       | [editor-readers](editor-readers.md)                                         | 17    |
| Terminal                                             | [terminal](terminal.md)                                                     | 18    |
| After-edit checks                                    | [after-edit-checks](after-edit-checks.md)                                   | 12    |
| Browser tool and evidence report                     | [tool-browser](tool-browser.md)                                             | 80    |
| Desktop control                                      | [desktop-screen](desktop-screen.md)                                         | 25    |
| Channels, Slack, pairing and presence                | [channels-mobile-pairing](channels-mobile-pairing.md)                       | 41    |
| Scheduler, routines, cloud sessions and runners      | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md)     | 65    |
| Failure reports, telemetry, diagnostics, feedback    | [telemetry-diagnostics-feedback](telemetry-diagnostics-feedback.md)         | 35    |
| Zero retention                                       | [zero-retention-privacy](zero-retention-privacy.md)                         | 9     |
| Chat navigation, bookmarks, pins and groups          | [chat-navigation](chat-navigation.md)                                       | 42    |
| Billing, usage and limits                            | [billing-usage-receipts](billing-usage-receipts.md)                         | 47    |
| Password change notice                               | [password-change-and-plugin-schemas](password-change-and-plugin-schemas.md) | 5     |
| Extra output folders                                 | [workspace-worktrees](workspace-worktrees.md)                               | 3     |
| Accounts, sign-in and connection                     | [accounts-and-sign-in](accounts-and-sign-in.md)                             | 44    |
| Sandbox, redaction and secrets                       | [sandbox-redaction-secrets](sandbox-redaction-secrets.md)                   | 52    |
| Permission modes and approvals                       | [permission-modes-approvals](permission-modes-approvals.md)                 | 40    |
| Database tool (built, not wired)                     | [agent-tools-reference](agent-tools-reference.md)                           | 6     |
| Slash commands and panel commands                    | [slash-commands](slash-commands.md)                                         | 21    |
| Conversation branch                                  | [conversation-branch](conversation-branch.md)                               | 6     |
| Prompt improver                                      | [prompt-improver](prompt-improver.md)                                       | 7     |
| Next prompt and side question                        | [next-prompt-and-side-question](next-prompt-and-side-question.md)           | 13    |
| Daily report                                         | [daily-report](daily-report.md)                                             | 7     |
| Explain symbol and code map                          | [explain-symbol-and-code-map](explain-symbol-and-code-map.md)               | 21    |
| Worktrees                                            | [worktrees-ready-to-run](worktrees-ready-to-run.md)                         | 16    |
| Git tool                                             | [tool-git](tool-git.md)                                                     | 35    |
| HTTP tool                                            | [tool-http](tool-http.md)                                                   | 18    |
| SSH tool                                             | [tool-ssh](tool-ssh.md)                                                     | 11    |
| Contract tool                                        | [tool-contract](tool-contract.md)                                           | 14    |
| Web research                                         | [tool-web-research](tool-web-research.md)                                   | 15    |
| Notebooks                                            | [notebooks](notebooks.md)                                                   | 10    |
| Code review, findings and quality gates              | [code-review](code-review.md)                                               | 53    |
| Review my changes                                    | [review-my-changes](review-my-changes.md)                                   | 7     |
| Review all changes, hunks, checkpoints and undo      | [review-all-changes](review-all-changes.md)                                 | 54    |
| Command, shell and process tools                     | [tool-command-shell-process](tool-command-shell-process.md)                 | 78    |
| Vision, attachments and documents                    | [vision-attachments-media](vision-attachments-media.md)                     | 33    |
| Workspace file tool                                  | [tool-file](tool-file.md)                                                   | 46    |
| Context, rules, notes and memory                     | [context-and-clawai-folder](context-and-clawai-folder.md)                   | 95    |
| Context meter, compaction, retries and long sessions | [long-sessions-recovery](long-sessions-recovery.md)                         | 74    |
| Models, routing and compare                          | [models-routing-compare](models-routing-compare.md)                         | 44    |
| Show features (front door) and feature hosting       | [show-features](show-features.md)                                           | 6     |
| Views, status bar and commands registration          | [webview-views-commands](webview-views-commands.md)                         | 89    |
| SDK                                                  | [sdk](sdk.md)                                                               | 64    |
| Command line                                         | [headless-cli](headless-cli.md)                                             | 46    |
| Runtime runs (the agent loop)                        | [runtime-v2-runs](runtime-v2-runs.md)                                       | 124   |
| Shared helpers                                       | [ARCHITECTURE](../../ARCHITECTURE.md)                                       | 9     |

### Model team

[model-team](model-team.md) - 22 files

- **core**: `model-team-*`
- **services**: `features/model-team-feature`, `model-team-*`
- **webview**: `extras/model-team-extra`

### Reviewed auto mode

[reviewed-auto-mode](reviewed-auto-mode.md) - 13 files

- **core**: `auto-review-*`
- **services**: `features/reviewed-auto-mode-feature`, `reviewed-auto-*`, `runtime-auto-review-gate`

### Protected files

[protected-paths](protected-paths.md) - 7 files

- **core**: `protected-paths-*`
- **infrastructure**: `protected-path-landing`

### Private files

[private-files](private-files.md) - 10 files

- **core**: `editor-readers-exclusion`, `exclude-glob`, `private-files-*`
- **infrastructure**: `vscode-private-files`
- **sdk**: `private-files-*`

### Goal mode

[goal-mode](goal-mode.md) - 26 files

- **core**: `goal-check`, `goal-loop`, `goal-mode-*`, `goal-spend`, `run-goal`
- **services**: `features/goal-mode-feature`, `goal-mode-*`
- **infrastructure**: `goal-tool-executor`
- **webview**: `extras/goal-mode-extra`, `goal-mode-markup`

### Create real files

[file-creation](file-creation.md) - 19 files

- **core**: `file-creation-*`
- **services**: `backend-file-creation`, `features/file-creation-feature`, `file-creation-*`
- **infrastructure**: `file-creation-*`, `vscode-file-creation-workspace`
- **backend**: `file-creation-*`
- **sdk**: `file-creation-*`

### Create images, audio and video

[media-creation](media-creation.md) - 26 files

- **core**: `media-creation-*`
- **services**: `backend-media-creation`, `features/media-creation-feature`, `media-creation-*`
- **infrastructure**: `media-creation-*`, `vscode-media-workspace`
- **backend**: `media-creation-*`
- **sdk**: `media-creation-*`, `media-transcribe-*`

### Hosted pages and delivered files

[agent-tools-reference](agent-tools-reference.md) - 8 files

- **core**: `artifact-publication`, `delivered-artifact`
- **services**: `artifact-delivery-service`, `backend-artifact-publisher`
- **infrastructure**: `artifact-tool-executor`
- **backend**: `artifact-client`

### Diagram files and diagrams in answers

[diagram-files](diagram-files.md) - 51 files

- **core**: `answer-rich-*`, `diagram`, `diagram-drawing`, `diagram-flowchart-*`, `diagram-sequence-*`, `diagrams/diagram-escape`, `diagrams/diagram-export`, `diagrams/diagram-layers`, `diagrams/diagram-layout`, `diagrams/diagram-mermaid-reader`, `diagrams/diagram-model`, `diagrams/diagram-prompt`, `diagrams/diagram-request`, `diagrams/diagram-sources`, `diagrams/diagram-tool`, `diagrams/diagram-write-*`, `platforms/catalog/design-platforms-diagrams`, `tex-math-*`
- **services**: `diagram-save`, `diagram-subject`, `features/answer-rich-feature`, `features/diagram-export-feature`
- **infrastructure**: `diagram-tool-executor`
- **sdk**: `diagram-tool`, `diagram-toolkit`
- **webview**: `extras/answer-rich-extra`

### Use my ClawAI connections

[clawai-connections](clawai-connections.md) - 12 files

- **services**: `clawai-connections-*`
- **backend**: `clawai-connections-client`

### Connect a platform and platform workflows

[connect-a-platform](connect-a-platform.md) - 77 files

- **core**: `mcp/mcp-credential-*`, `mcp/mcp-oauth-*`, `platforms/catalog/cloud-platforms-*`, `platforms/catalog/data-platforms-*`, `platforms/catalog/design-platforms-media`, `platforms/catalog/design-platforms-tools`, `platforms/catalog/documents-platforms-*`, `platforms/catalog/oauth-endpoints`, `platforms/catalog/quality-platforms-*`, `platforms/catalog/work-platforms-*`, `platforms/platform-catalog`, `platforms/platform-match`, `platforms/platform-server`, `platforms/workflows/platform-workflow-*`
- **services**: `features/platform-connections-feature`, `features/platform-workflows-feature`, `mcp-credential-*`, `mcp-oauth-*`, `platform-connection-*`, `platform-workflow-*`
- **infrastructure**: `mcp/mcp-credential-*`, `mcp/mcp-oauth-*`
- **headless**: `mcp/mcp-credential-variable`, `mcp/mcp-token-file`

### MCP servers

[mcp](mcp.md) - 39 files

- **core**: `agent-import/agent-import-mcp`, `mcp/json-rpc`, `mcp/mcp`, `mcp/mcp-config`, `mcp/mcp-fingerprint`, `mcp/mcp-launch`, `mcp/mcp-policy-classification`, `mcp/mcp-protocol`, `mcp/mcp-server-policy`, `mcp/mcp-tool-definition`, `plugin-mcp`
- **services**: `mcp-registration`, `mcp-server-registry`
- **infrastructure**: `mcp-tool-executor`, `mcp/mcp-client`, `mcp/mcp-connection-factory`, `mcp/mcp-http-transport`, `mcp/mcp-launch-description`, `mcp/mcp-masked-transport`, `mcp/mcp-pending-requests`, `mcp/mcp-pinned-fetch`, `mcp/mcp-stdio-transport`, `mcp/mcp-transport`
- **sdk**: `mcp-toolkit`
- **headless**: `headless-args-mcp`, `mcp/mcp-login-*`, `mcp/mcp-loopback`, `mcp/mcp-open-url`

### Plugins, marketplaces and hooks

[plugins-hooks](plugins-hooks.md) - 59 files

- **core**: `lifecycle-hook-*`, `plugin-agents`, `plugin-failure`, `plugin-git-marketplace`, `plugin-hook-approval`, `plugin-manifest`, `plugin-marketplace-*`, `plugin-path`, `plugin-signature-*`
- **services**: `features/lifecycle-events-feature`, `hooked-sub-agent-executor`, `lifecycle-hook-*`, `plugin-commands`, `plugin-failure-message`, `plugin-labels`, `plugin-marketplace-*`, `plugin-skill-source`, `plugin-store`, `register-plugin-*`, `workspace-lifecycle-hooks`, `workspace-plugins`
- **infrastructure**: `plugin-archive`, `plugin-download`, `plugin-git-*`, `plugin-network-guard`, `vscode-hook-runner`, `vscode-plugin-file-system`
- **views**: `plugin-tree-provider`

### Import from other agents

[import-from-other-agents](import-from-other-agents.md) - 9 files

- **core**: `agent-import/agent-import-convert`, `agent-import/agent-import-text`
- **services**: `features/import-settings-feature`
- **infrastructure**: `agent-import-*`
- **headless**: `import-cli`

### Debug mode

[debug-mode](debug-mode.md) - 14 files

- **core**: `debug-mode-prompt`, `debug-probes`, `debug-state`
- **services**: `debug-mode-*`, `features/debug-mode-feature`

### Specs

[specs](specs.md) - 20 files

- **core**: `command-spec`, `spec-document`, `spec-issue`, `spec-prompts`, `spec-tasks`
- **services**: `features/specifications-feature`, `spec-agent`, `spec-approvals`, `spec-commands`, `spec-files`, `spec-issue-source`, `spec-messages`, `spec-service`
- **views**: `specs-view`

### Plan comments and interview mode

[plan-comments](plan-comments.md) - 15 files

- **core**: `interview-command`, `plan-comment`
- **services**: `features/plan-comments-feature`, `interview-plan-mode`, `plan-comment-service`, `plan-conversation`, `plan-execution-lock`, `plan-review-messages`
- **infrastructure**: `plan-document-adapter`

### Task plan, plan revisions, flagship stages

[task-plan-goals-flagship](task-plan-goals-flagship.md) - 27 files

- **core**: `agent-tasks`, `flagship-acceptance`, `flagship-admission`, `flagship-delivery`, `flagship-stage-*`, `flagship-strategy`, `implementation-plan`, `plan-revision`, `runtime/flagship-stage-input-schema`
- **services**: `flagship-delivery-service`, `runtime-flagship-*`
- **infrastructure**: `flagship-tool-executor`, `planning-tool-executor`
- **sdk**: `task-plan-*`
- **headless**: `headless-plan-file`

### Agent team, sub-agents and orchestration

[agent-team-orchestration](agent-team-orchestration.md) - 94 files

- **core**: `agent-board`, `agent-mailbox`, `cross-window-mailbox`, `multi-agent-dag`, `saved-workflow-*`, `sub-agent-*`, `workflow-template`
- **services**: `agent-coordinator-*`, `agent-workflow-service`, `runtime-studio-sub-agents`, `runtime-sub-agent-executor`, `saved-workflow-picks`, `sub-agent-*`, `workflow-service`
- **infrastructure**: `agent-board-tool-executor`, `agent-mailbox-tool-executor`, `cross-window-mailbox-*`, `integration-tool-executor`, `sub-agent-tool-executor`, `vscode-cross-window-mailbox`, `vscode-sub-agent-*`, `vscode-workflow-store`, `workflow-store-tool-executor`
- **backend**: `integration-contracts`
- **sdk**: `agent-team-*`, `orchestrate`, `orchestrate-conflicts`, `orchestrate-engine`, `orchestrate-format`, `orchestrate-graph`, `orchestrate-models`, `orchestrate-plan`, `orchestrate-report-*`, `orchestrate-runner`, `orchestrate-validate`
- **headless**: `orchestrate-args`, `orchestrate-cli`, `orchestrate-output`

### Agents and Runs view

[agents-overview](agents-overview.md) - 12 files

- **core**: `agents-overview-*`
- **services**: `agents-overview-*`, `features/agents-overview-feature`
- **views**: `agents-overview-*`

### CI watch

[ci-watch](ci-watch.md) - 8 files

- **core**: `ci-watch`
- **services**: `ci-watch-*`, `features/ci-watch-feature`

### Pull request review

[pull-request-review](pull-request-review.md) - 9 files

- **core**: `pull-request-review`
- **services**: `features/pull-request-review-feature`, `pull-request-monitor-service`, `pull-request-review-service`
- **infrastructure**: `vscode-pull-request-alerts`

### Pull requests and GitHub

[tool-pull-requests](tool-pull-requests.md) - 31 files

- **core**: `pull-request-actions`, `pull-request-diff`, `pull-request-readiness`, `pull-request-text`
- **services**: `pull-request-actions-service`, `pull-request-command`, `pull-request-gh-runner`, `pull-request-service`, `runtime-studio-pull-requests`
- **infrastructure**: `pull-request-tool-executor`
- **sdk**: `pr-repository`, `pr-runs`, `pr-tool-*`, `pr-toolkit`

### Merge conflicts

[merge-conflicts](merge-conflicts.md) - 10 files

- **core**: `merge-conflict-*`
- **services**: `features/merge-conflicts-feature`, `merge-conflict-*`, `register-merge-conflict-command`

### Commit message

[commit-message](commit-message.md) - 7 files

- **core**: `commit-message`
- **services**: `commit-message-command`, `features/commit-message-feature`
- **infrastructure**: `commit-change-reader`

### Fix with ClawAI

[fix-with-clawai](fix-with-clawai.md) - 14 files

- **core**: `failure-location`, `fix-with-clawai`
- **services**: `features/fix-with-clawai-feature`, `fix-with-clawai-*`, `open-fix-run`

### Inline completion

[inline-completion](inline-completion.md) - 12 files

- **core**: `inline-completion-*`
- **services**: `features/inline-completion-feature`, `inline-completion-*`

### Comment requests

[comment-requests](comment-requests.md) - 8 files

- **core**: `comment-request`
- **services**: `comment-request-*`, `features/comment-requests-feature`

### Follow the agent and keep awake

[follow-agent-and-keep-awake](follow-agent-and-keep-awake.md) - 13 files

- **core**: `followed-file`, `keep-awake`
- **services**: `features/follow-agent-feature`, `features/keep-awake-feature`, `follow-agent-*`, `keep-awake-service`
- **infrastructure**: `followed-file-guard`, `keep-awake-helper`

### Editor readers

[editor-readers](editor-readers.md) - 17 files

- **core**: `editor-readers`, `workspace-diagnostics`
- **services**: `attach-editor-commands`, `editor-readers-service`, `features/editor-readers-feature`
- **infrastructure**: `editor-readers-holder`, `editor-tool-*`, `vscode-editor-*`, `vscode-workspace-diagnostics`
- **webview**: `extras/editor-readers-extra`

### Terminal

[terminal](terminal.md) - 18 files

- **core**: `runtime/runtime-terminal-events`, `terminal-codes`, `terminal-line-editor`, `terminal-output`, `terminal-reference`, `terminal-run-report`
- **services**: `attach-terminal-*`
- **infrastructure**: `agent-terminal`, `vscode-terminal-capture`
- **headless**: `chat-terminal`, `terminal-text`

### After-edit checks

[after-edit-checks](after-edit-checks.md) - 12 files

- **core**: `after-edit-*`, `autosave-policy`
- **services**: `after-edit-service`, `features/after-edit-checks-feature`
- **infrastructure**: `after-edit`, `vscode-document-formatter`, `vscode-quiet-document`

### Browser tool and evidence report

[tool-browser](tool-browser.md) - 80 files

- **core**: `browser-device`, `browser-engine`, `browser-evidence-report`, `browser-operation`, `browser-origins`, `browser-reference`, `command-sandbox-egress`
- **services**: `attach-browser-*`, `browser-authorization-service`, `browser-controller-service`, `browser-evidence-*`, `browser-observation-*`, `features/browser-evidence-feature`
- **infrastructure**: `browser-engine-setting`, `browser-evidence-*`, `browser-live-pages`, `browser-session-egress`, `browser-tool-executor`, `playwright-browser-*`, `playwright-page-actions`
- **sdk**: `browser-call-deadline`, `browser-device-session`, `browser-egress-*`, `browser-engine-proof`, `browser-page-*`, `browser-redirect-guard`, `browser-session`, `browser-tool-*`, `browser-toolkit`, `command-egress-*`
- **webview**: `extras/browser-evidence-extra`

### Desktop control

[desktop-screen](desktop-screen.md) - 25 files

- **core**: `desktop-container`, `desktop-refusal`, `desktop-screen-*`, `desktop-screenshot`
- **services**: `desktop-containers`, `desktop-screen-*`, `desktop-session`, `features/desktop-screen-feature`
- **infrastructure**: `desktop-driver-channel`, `desktop-tool-executor`

### Channels, Slack, pairing and presence

[channels-mobile-pairing](channels-mobile-pairing.md) - 41 files

- **core**: `channel-inbox`, `channel-message-format`, `pairing-panel-*`, `presence-heartbeat`, `qr-code`, `qr-codewords`, `qr-layout`, `qr-mask`, `qr-reed-solomon`, `qr-svg`, `slack-notification`
- **services**: `channel-inbox-watcher`, `device-pairing-flow`, `pairing-qr-panel`, `presence-heartbeat-service`, `register-account-presence`, `remote-channel-commands`, `slack-notifier`, `slack-settings-command`
- **infrastructure**: `presence-lease-file`
- **backend**: `channel`, `channel-client`, `device-pairing-client`, `presence-client`
- **sdk**: `run-presence`

### Scheduler, routines, cloud sessions and runners

[scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md) - 65 files

- **core**: `cloud-session-command`, `cron-expression`, `remote-command-policy`, `remote-job`, `resume-readiness`, `routine`, `runner-prompt-policy`, `runner-workspace-fit`, `scheduled-task-*`, `session-handoff`, `window-handoff`
- **services**: `backend-remote-jobs`, `cloud-session-command`, `generation-scheduler`, `remote-command-loop`, `remote-control-commands`, `remote-session-commands`, `resume-conversation-command`, `routine-commands`, `runner-compliance-label`, `runner-prompt-executor`, `scheduled-task-service`, `session-handoff`
- **infrastructure**: `remote-trigger-tool-executor`, `runner-command-executor`, `schedule-store`, `schedule-tool-executor`
- **backend**: `agent-remote-client`, `remote-job-*`, `remote-session-*`, `routine-client`

### Failure reports, telemetry, diagnostics, feedback

[telemetry-diagnostics-feedback](telemetry-diagnostics-feedback.md) - 35 files

- **core**: `diagnostic-report-*`, `otlp-export`, `otlp-metrics`, `run-telemetry`, `telemetry-headers`, `token-telemetry`
- **services**: `diagnostic-report-*`, `features/diagnostic-reports-feature`, `observability-service`, `otlp-sink-factory`, `outdated-server-notice`, `send-feedback-command`, `telemetry-header-store`, `telemetry-headers-command`
- **infrastructure**: `diagnostic-report-queue-file`, `otlp-observability-sink`, `otlp-post`, `vscode-observability-sink`
- **backend**: `feedback-client`

### Zero retention

[zero-retention-privacy](zero-retention-privacy.md) - 9 files

- **core**: `zero-retention-*`
- **services**: `zero-retention-*`
- **backend**: `zero-retention-*`

### Chat navigation, bookmarks, pins and groups

[chat-navigation](chat-navigation.md) - 42 files

- **core**: `chat-bookmarks`, `chat-navigation-*`, `code-block-target`, `conversation-excerpt`, `mention-match`, `thread-group`, `thread-list`, `thread-source`, `thread-title`, `transcript-export`, `turn-navigation`
- **services**: `chat-bookmark-store`, `code-block-actions`, `conversation-pin`, `conversation-session-service`, `features/chat-navigation-feature`, `group-conversation-*`, `mention-suggestion-*`, `thread-group-store`, `thread-organization-*`, `transcript-export-command`
- **infrastructure**: `vscode-mention-index`
- **backend**: `thread-client`
- **webview**: `chat-navigation-markup`, `chat-selection-control`, `extras/chat-navigation-extra`

### Billing, usage and limits

[billing-usage-receipts](billing-usage-receipts.md) - 47 files

- **core**: `account-usage`, `billing-link`, `daily-allowance`, `limit-refusal`, `usage-attribution`, `usage-report`
- **services**: `account-usage-wording`, `daily-allowance`, `limit-refusal-notice`, `show-usage-*`, `usage-refresher`
- **backend**: `credit-wallet-*`, `incident-client`, `limit-refusal-messages`, `usage-breakdown-*`
- **sdk**: `agent-spend-limit`, `limit-failure`
- **headless**: `headless-account-usage`, `headless-spend-*`, `runtime-limit-reached-error`, `runtime-rate-limited-error`, `spend-guard`

### Password change notice

[password-change-and-plugin-schemas](password-change-and-plugin-schemas.md) - 5 files

- **core**: `password-change`
- **services**: `features/password-change-feature`, `password-change-notice`

### Extra output folders

[workspace-worktrees](workspace-worktrees.md) - 3 files

- **core**: `external-output-grants`, `runtime/external-output-catalog`
- **services**: `external-output-grant-service`

### Accounts, sign-in and connection

[accounts-and-sign-in](accounts-and-sign-in.md) - 44 files

- **core**: `access-token-expiry`, `account-epoch`, `backend-error-body`, `configuration`, `connection-default-migration`, `loopback-authorization`, `organization-permission-floor`, `organization-trust`, `session-vault`, `vscode-authorization`
- **services**: `configuration-service`, `connection-default-migration`, `server-readiness-service`
- **infrastructure**: `installation-key`
- **backend**: `backend-client`, `backend-error-message`, `backend-errors`, `backend-fetch`, `backend-response`, `backend-runtime-client`, `organization-policy-client`, `response-lease`, `session-refresher`
- **sdk**: `session-credentials`
- **headless**: `headless-session-store`, `headless-sign-in`, `runtime-unavailable-error`, `token-session`

### Sandbox, redaction and secrets

[sandbox-redaction-secrets](sandbox-redaction-secrets.md) - 52 files

- **core**: `command-sandbox-wrappers`, `elevation-contract`, `executable-candidates`, `executable-lookup-*`, `external-text`, `inherited-environment`, `job-secrets`, `network-address`, `private-address`, `redaction`, `redaction-linear`, `runtime/runtime-executable-tools`, `sandbox-capability`, `secret-key-formats`, `staged-secret-scan`, `wildcard-matcher`
- **services**: `command-sandbox-offer`, `elevation-broker-service`, `external-text-guard`, `features/command-sandbox-offer-feature`, `runtime-studio-elevation`
- **infrastructure**: `command-sandbox-*`, `elevation-tool-executor`, `hardened-git`, `native-elevation-adapter`, `safe-runtime-fixture-executor`, `sandboxed-background-launch`, `vscode-command-sandbox`, `vscode-sandbox-probe`, `windows-elevation-script`
- **sdk**: `command-tool-secrets`
- **headless**: `headless-args-sandbox`, `headless-sandbox`

### Permission modes and approvals

[permission-modes-approvals](permission-modes-approvals.md) - 40 files

- **core**: `approval-broker`, `approval-card`, `database-statement-policy`, `enterprise-policy`, `permission-policy`, `policy-grants`, `policy-rule-match`, `policy-v2`, `run-approval-receipt`, `workspace-approval-memory`, `workspace-mutation-gate`, `workspace-path-policy`
- **services**: `project-policy-service`, `read-only-tool-policy`, `runtime-approval-*`, `runtime-policy-v2-*`, `runtime-recovery-policy`, `runtime-studio-approvals`
- **sdk**: `permission-mode-policy`, `permission-modes`, `tool-permission-table`
- **headless**: `headless-approval`, `headless-command-policy`, `retry-policy`

### Database tool (built, not wired)

[agent-tools-reference](agent-tools-reference.md) - 6 files

- **services**: `database-engine-classifier`, `database-profile-vault`, `database-read-only-session`, `database-workbench-service`, `runtime-studio-database`
- **infrastructure**: `database-tool-executor`

### Slash commands and panel commands

[slash-commands](slash-commands.md) - 21 files

- **core**: `built-in-*`, `panel-commands`, `skill-definition`, `slash-command`
- **services**: `built-in-skill-l10n`, `features/slash-commands-feature`, `panel-command-l10n`, `skill-catalog-*`, `skill-expansion`, `slash-command-offers`, `workspace-skill-catalog`
- **infrastructure**: `vscode-skill-source`
- **headless**: `headless-slash-commands`
- **webview**: `extras/slash-commands-extra`

### Conversation branch

[conversation-branch](conversation-branch.md) - 6 files

- **core**: `conversation-branch`
- **services**: `conversation-branch-service`, `features/conversation-branch-feature`
- **backend**: `thread-branch-client`
- **webview**: `extras/conversation-branch-extra`

### Prompt improver

[prompt-improver](prompt-improver.md) - 7 files

- **core**: `prompt-composition`, `prompt-improvement`
- **services**: `features/prompt-improver-feature`
- **webview**: `extras/prompt-improver-extra`

### Next prompt and side question

[next-prompt-and-side-question](next-prompt-and-side-question.md) - 13 files

- **core**: `next-prompt`, `side-question`
- **services**: `features/next-prompt-feature`, `next-prompt-service`, `side-answer-document`, `side-question-*`
- **webview**: `extras/next-prompt-extra`

### Daily report

[daily-report](daily-report.md) - 7 files

- **core**: `daily-report-*`
- **services**: `daily-report-*`, `features/daily-report-feature`

### Explain symbol and code map

[explain-symbol-and-code-map](explain-symbol-and-code-map.md) - 21 files

- **core**: `code-excerpt`, `code-map-*`, `code-page-*`, `symbol-explanation`, `workspace-symbols`
- **services**: `code-map-service`, `code-page-panels`, `features/code-map-feature`, `features/symbol-explainer-feature`, `symbol-evidence-collector`
- **infrastructure**: `vscode-workspace-symbols`

### Worktrees

[worktrees-ready-to-run](worktrees-ready-to-run.md) - 16 files

- **core**: `session-worktree`, `worktree-setup`
- **services**: `agent-worktree-service`, `features/worktree-setup-feature`, `manage-worktrees-command`, `worktree-file-setup`, `worktree-setup-command`
- **infrastructure**: `worktree-file-copier`, `worktree-git`, `worktree-links`, `worktree-preparation`, `worktree-tool-executor`

### Git tool

[tool-git](tool-git.md) - 35 files

- **core**: `git-bypass`, `git-failure`, `git-hardening`, `git-operation`, `repository-identity`, `repository-ref`, `repository-skill`
- **services**: `git-agent-service`, `workspace-repository-ref`
- **infrastructure**: `git-merge-base`, `git-own-commits`, `git-tool-executor`, `vscode-git-repositories`, `workspace-git-facts`, `workspace-repository-identity`
- **sdk**: `git-tools-*`, `write-scope-git`

### HTTP tool

[tool-http](tool-http.md) - 18 files

- **infrastructure**: `http-request-tool-executor`
- **sdk**: `document-text-http`, `http-address`, `http-host-rules`, `http-tool-*`, `vision-port-http`, `web-research-http`
- **headless**: `runtime-http-error`

### SSH tool

[tool-ssh](tool-ssh.md) - 11 files

- **core**: `ssh-read-*`
- **infrastructure**: `ssh-read-*`
- **sdk**: `ssh-read-toolkit`

### Contract tool

[tool-contract](tool-contract.md) - 14 files

- **infrastructure**: `contract-tool-*`
- **sdk**: `contract-check`, `contract-import`, `contract-openapi`, `contract-postman`, `contract-runner`, `contract-tool`, `contract-toolkit`, `contract-values`

### Web research

[tool-web-research](tool-web-research.md) - 15 files

- **core**: `research-mode`, `web-crawl`, `web-page-digest`, `web-research-*`
- **services**: `backend-web-research`, `web-research`
- **infrastructure**: `web-research-tool-executor`
- **backend**: `research-client`
- **sdk**: `web-toolkit`

### Notebooks

[notebooks](notebooks.md) - 10 files

- **core**: `notebook-document`, `notebook-execution`
- **services**: `notebook-tool`
- **infrastructure**: `notebook-path-guard`, `notebook-tool-executor`, `vscode-notebook-*`

### Code review, findings and quality gates

[code-review](code-review.md) - 53 files

- **core**: `code-review`, `dependency-audit`, `findings`, `preview-edits`, `quality-graph`, `review-diff`, `review-problems`, `review-repo-guidance`, `review-target`, `sarif`
- **services**: `findings-service`, `review-comment-command`, `review-diff-source`, `review-finding-code-actions`
- **infrastructure**: `dependency-audit-tool-executor`, `quality-tool-executor`, `review-problems-publisher`, `review-tool-executor`, `sarif-import-tool-executor`, `vscode-dependency-audit-port`, `vscode-sarif-port`
- **backend**: `review-action-client`
- **sdk**: `code-gates-*`

### Review my changes

[review-my-changes](review-my-changes.md) - 7 files

- **services**: `features/review-my-changes-feature`, `register-review-my-changes`, `review-my-changes-*`

### Review all changes, hunks, checkpoints and undo

[review-all-changes](review-all-changes.md) - 54 files

- **core**: `applied-feed`, `change-order-*`, `checkpoint`, `conversation-rewind`, `edit-hunks`, `edit-plan`, `edit-review`, `file-transaction-*`
- **services**: `checked-files`, `checkpoint-command`, `checkpoint-store`, `conversation-rewind-command`, `features/hunk-review-*`, `features/review-all-changes-feature`, `file-lease-manager`, `file-transaction-*`, `hunk-review-board`, `rejected-change-notes`, `review-all-changes-*`, `run-change-recorder`, `safe-edit-*`, `small-patch-safety`, `workspace-checkpoints`
- **infrastructure**: `atomic-file`, `vscode-file-transaction-adapter`, `vscode-workspace-edit-adapter`
- **views**: `diff-preview-provider`, `preview-draft-file-system`
- **webview**: `extras/hunk-review-extra`

### Command, shell and process tools

[tool-command-shell-process](tool-command-shell-process.md) - 78 files

- **core**: `bounded-output`, `command-context`, `command-tokenizer`, `command-yield`, `container-operation`, `development-service`, `monitor-condition`, `process-termination`, `process-tool`
- **services**: `attach-session-command`, `command-failure-notice`, `container-engine-service`, `development-service-manager`, `development-tool-discovery-service`, `process-supervisor-service`
- **infrastructure**: `bounded-command-runner`, `command-launch-plan`, `command-yield`, `container-tool-executor`, `development-service-*`, `monitor-tool-executor`, `notify-user-tool-executor`, `process-supervisor-tool-executor`, `process-terminator`, `shell-script-tool-executor`, `spawn-from-path`, `structured-command-tool-executor`, `vscode-development-service-adapter`, `vscode-monitor-port`
- **sdk**: `command-confinement`, `command-tool-background`, `command-tool-definition`, `command-tool-foreground`, `command-tool-hints`, `command-tool-output`, `command-tool-request`, `command-tool-spawn`, `process-watch-*`, `shell-deny`, `shell-detect`, `shell-log`, `shell-refusal-error`, `shell-screen-*`, `shell-tool-*`, `write-scope-command`
- **headless**: `headless-args-shell`

### Vision, attachments and documents

[vision-attachments-media](vision-attachments-media.md) - 33 files

- **core**: `attachment-drop`, `attachment-preparation`, `chat-attachment`, `document-read-format`, `image-metadata`, `model-vision`, `pdf-page-budget`, `voice-dictation`
- **services**: `attachment-request-service`, `attachment-upload-service`, `backend-pdf-text`, `dictation-fallback-command`, `drop-uris-command`
- **infrastructure**: `vscode-filesystem-binary-read`
- **backend**: `pdf-text-client`
- **sdk**: `file-tools-document`, `prompt-images`, `vision-errors`, `vision-image-*`, `vision-models`, `vision-tool`
- **headless**: `headless-args-vision`

### Workspace file tool

[tool-file](tool-file.md) - 46 files

- **core**: `file-agent`, `file-range-reference`, `glob-match`, `memory-file-discovery`, `path-inside`, `runtime/runtime-result-files`, `workspace-containment`, `workspace-file-containment`, `workspace-scope`, `workspace-search-query`
- **services**: `file-agent-catalog-service`, `workspace-scope-service`
- **infrastructure**: `vscode-file-agent-source`, `vscode-filesystem-tool-executor`, `workspace-file-scan`, `workspace-scan`, `workspace-search-matches`
- **backend**: `file-client`
- **sdk**: `agent-context-files`, `agent-file-source`, `file-tools-args`, `file-tools-glob`, `file-tools-media`, `file-tools-pattern`, `file-tools-read`, `file-tools-search`, `file-tools-slice`, `knowledge-glob-match`, `write-scope-audit`, `write-scope-guard`, `write-scope-guard-upstream`, `write-scope-path`

### Context, rules, notes and memory

[context-and-clawai-folder](context-and-clawai-folder.md) - 95 files

- **core**: `context-budget`, `context-collector`, `context-compaction`, `context-defaults`, `context-envelope`, `context-freshness`, `context-meter-*`, `context-mode`, `context-prompt`, `empty-context`, `folder-choices`, `output-style`, `scoped-rule-*`, `workspace-intelligence-graph`
- **services**: `agent-context-service`, `clawai-initializer`, `context-freshness-*`, `features/context-meter-feature`, `features/project-memory-feature`, `features/scoped-rules-feature`, `folder-choice-consent`, `global-context-service`, `output-style-catalog`, `project-memory-*`, `run-scoped-context`, `runtime-studio-knowledge`, `scoped-rules-*`, `select-output-*`, `workspace-context-service`, `workspace-intelligence-service`
- **infrastructure**: `intelligence-tool-executor`, `knowledge-tool-executor`, `vscode-context-range-reader`, `vscode-intelligence-index`
- **sdk**: `agent-context`, `create-agent-context`, `knowledge-chunks`, `knowledge-corpus`, `knowledge-files`, `knowledge-ignore`, `knowledge-index`, `knowledge-preamble`, `knowledge-read`, `knowledge-sanitize`, `knowledge-search`, `knowledge-task`, `knowledge-tool`, `knowledge-toolkit`, `notes-store`, `notes-tool`, `project-memory-*`, `scoped-rules-*`, `thread-memory`
- **headless**: `headless-context`
- **views**: `setup-context-key`
- **webview**: `context-meter-markup`, `extras/context-meter-extra`

### Context meter, compaction, retries and long sessions

[long-sessions-recovery](long-sessions-recovery.md) - 74 files

- **core**: `compaction-trigger-*`, `durable-run-journal`, `fallback-model-list`, `provider-circuit`, `provider-retry`, `repetition-guard`, `retry-after`, `retry-classifier`, `run-journal-search`, `runtime/runtime-event-stream`, `runtime/runtime-no-progress`, `runtime/runtime-repetition`, `runtime/runtime-run-ended`, `runtime/runtime-stream-*`
- **services**: `agent-run-chat-retry`, `auto-compaction-service`, `compact-conversation-*`, `conversation-compaction`, `run-journal-service`, `runtime-event-stream-service`, `runtime-journal-tracker`, `runtime-studio-fallback`, `runtime-studio-fallback-notice`, `runtime-studio-idle-failure`, `runtime-studio-retry`, `runtime-tool-repetition`
- **infrastructure**: `run-journal-tool-executor`, `vscode-run-journal-adapter`
- **backend**: `backend-retry`
- **sdk**: `agent-run-fallback`, `auto-continue`, `model-fallback`, `repetition-guard-*`, `run-ended-watch`
- **headless**: `retry-after`, `runtime-event-stream`
- **webview**: `chat-compaction-*`

### Models, routing and compare

[models-routing-compare](models-routing-compare.md) - 44 files

- **core**: `advisor`, `compare-lane-accumulator`, `compare-verdict`, `effort-mode`, `fast-mode`, `generation-queue`, `generation-thread-registry`, `model-access-merge`, `model-catalog`, `model-json`, `model-switch`, `model-tools`, `reasoning-visibility`, `speed-mode`
- **services**: `backend-advisor`, `compare-models-command`, `compare-stream-collector`, `fast-mode-command`, `model-helper`, `model-service`, `runtime-studio-helpers`
- **infrastructure**: `advisor-tool-executor`
- **backend**: `model-access-client`, `model-catalog-client`
- **headless**: `headless-list-models`
- **webview**: `chat-compare-message`

### Show features (front door) and feature hosting

[show-features](show-features.md) - 6 files

- **services**: `feature-host`, `feature-settings`, `feature-turn-on`, `features/show-features-feature`, `register-features`, `show-features-groups`

### Views, status bar and commands registration

[webview-views-commands](webview-views-commands.md) - 89 files

- **core**: `agent-attention`, `chat-session-*`, `closed-session-stack`, `copyright`, `copyright-markup`, `deep-link`, `extension-state`, `onboarding-checklist`, `panel-placement`, `session-recap`, `status-line`, `user-notification`, `user-question`, `view-density`
- **services**: `automation-commands`, `cancellable-progress`, `chat-participant-service`, `chat-service`, `chat-view-placement-command`, `composer-reference-commands`, `deep-link-handler`, `integration-commands`, `integration-coordinator-service`, `integration-registration`, `lifecycle-announce`, `open-in-new-*`, `panel-reports`, `register-chat-*`, `register-code-*`, `register-connected-commands`, `register-core-commands`, `register-reopen-closed-chat-command`, `search-run-history-command`, `session-control-*`, `session-followup`, `session-recap-command`, `streamed-answer`, `studio-request`
- **headless**: `chat-history`
- **views**: `attention-items`, `attention-view`, `claw-icon-path`, `notification-controller`, `state-tree-provider`, `status-bar-controller`, `tree-probe`
- **webview**: `chat-composer-markup`, `chat-extras`, `chat-history-message`, `chat-icons`, `chat-inbound-message`, `chat-markup`, `chat-placement`, `chat-public-state`, `chat-session-*`, `chat-view-*`, `prompt-admission-flow`, `request-scope`, `setup-action`
- **src**: `src/extension-test-api`, `src/extension`, `src/vitest-globals.d.ts`

### SDK

[sdk](sdk.md) - 64 files

- **sdk**: `agent-events`, `agent-inputs`, `agent-sdk`, `agent-tool-result`, `agent-toolkit`, `budget-profiles`, `create-agent-failure`, `deferred-run`, `deferred-toolkit`, `deferred-tools`, `done-checks`, `index`, `node-env-proxy`, `observed-toolkit`, `opt-in-toolkit`, `pinned-connection`, `pinned-fetch`, `protected-write-check`, `run-budget`, `run-lost`, `runtime-failure`, `server-budget`, `tool-alias`, `tool-allowance`, `tool-catalog-*`, `tool-filter`, `tool-result-guard`, `toolkit-compose`, `tools-profile`, `workspace-tool-*`, `workspace-toolkit-*`

### Command line

[headless-cli](headless-cli.md) - 46 files

- **headless**: `chat-args`, `chat-cli`, `chat-commands`, `chat-input`, `chat-interrupt`, `headless-agent-config`, `headless-args-controls`, `headless-args-extras`, `headless-args-opt-in`, `headless-args-output`, `headless-args-plan`, `headless-args-tools`, `headless-cli`, `headless-done-checks`, `headless-failure-text`, `headless-inputs`, `headless-main`, `headless-output`, `headless-result`, `headless-script-*`, `headless-session`, `headless-thread`, `headless-transport`, `output-schema`, `piped-input`, `runtime-start-conflict`, `shared-sessions`, `structured-output`

### Runtime runs (the agent loop)

[runtime-v2-runs](runtime-v2-runs.md) - 124 files

- **core**: `agent-mode`, `agent-run`, `conversation-end`, `evidence-bundle`, `headless-outcome`, `interactive-invocation`, `opt-in-tool-settings`, `run-boundary`, `runtime/capability-manifest`, `runtime/runtime-chat-route`, `runtime/runtime-deferred-tools`, `runtime/runtime-event-admission`, `runtime/runtime-event-identity`, `runtime/runtime-event-outcome`, `runtime/runtime-event-reducer`, `runtime/runtime-event-reducer-bounds`, `runtime/runtime-event-reducer-budget`, `runtime/runtime-invocation-registry`, `runtime/runtime-json-value`, `runtime/runtime-negotiation`, `runtime/runtime-operation-classification`, `runtime/runtime-protocol`, `runtime/runtime-read-only`, `runtime/runtime-resumed-run`, `runtime/runtime-run-budget`, `runtime/runtime-run-collection`, `runtime/runtime-run-state`, `runtime/runtime-run-state-shadow`, `runtime/runtime-steering-queue`, `runtime/runtime-tool-*`, `session-lock`, `sse-decoder`, `tool-activity`, `tool-outcome`
- **services**: `agent-connection-service`, `agent-data-service`, `agent-execution-presenter`, `agent-run-guards`, `agent-run-service`, `agent-task-service`, `backend-tool-ports`, `conversation-end-service`, `evidence-bundle-service`, `execution-target-registry`, `prompt-execution-service`, `request-admission-service`, `run-lifecycle-watch`, `run-queued-agent`, `runtime-after-tool`, `runtime-chat`, `runtime-explicit-scope`, `runtime-failure-wording`, `runtime-protocol-service`, `runtime-recovery-launcher`, `runtime-run-*`, `runtime-startup-recovery`, `runtime-steering-sender`, `runtime-studio-execution`, `runtime-studio-media`, `runtime-studio-opt-in-tools`, `runtime-studio-registrations`, `runtime-studio-stores`, `runtime-tool-dispatcher`, `runtime-tool-router`, `runtime-tool-time-limit-run`, `runtime-ui-projection`, `target-aware-tool-router`, `tool-result-prompt`, `vscode-runtime-*`
- **infrastructure**: `ask-user-tool-executor`, `backend-runtime-transport`, `deterministic-evidence-archive`, `end-conversation-tool-executor`, `evidence-tool-executor`, `opt-in-tools`, `runtime-run-state-log`, `tool-search-tool-executor`, `vscode-opt-in-tool-settings`, `vscode-runtime-*`
- **backend**: `runtime-deferred-tools.contracts`

### Shared helpers

[ARCHITECTURE](../../ARCHITECTURE.md) - 9 files

- **core**: `time-limited`, `trim-characters`, `typed-text`
- **infrastructure**: `claw-logger`, `output-logger`, `vscode-user-notifier`
- **backend**: `contracts`

## Review when

- A source file is added, renamed or removed (a new feature needs a row here and a page in the [features index](README.md)), or a feature moves to another file family.
- The layering of `src/` changes.

Last verified: 2026-12-24 against version 1.148.0 (2229 files in `src/`).
