# Data

<!-- akinator:generated:begin -->
<!-- Facts detected from the tree. This block is rewritten on every run;
     write outside it. Nothing here is guessed: every row names its file. -->

### Databases

Nothing detected.

### Caches

Nothing detected.

### Queues and brokers

Nothing detected.

### ORMs and query layers

Nothing detected.

### Migrations

Nothing detected.

### Connection settings (env var names)

Nothing detected.

Regenerate with: `python skills/akinator/scripts/extract_platform.py --write`
<!-- akinator:generated:end -->

What this answers: databases, caches, queues.

Part of the [project wiki](../index.md). One canonical home per fact -
link to it, never copy it. Current truth, history and future intent are
kept apart and labelled.

## What this extension stores

The extension has no database, no cache server and no queue. The generated block above is empty for
that reason. The ClawAI backend keeps conversations, messages, files, models, entitlements and
quotas ([ARCHITECTURE](../../ARCHITECTURE.md), "Ownership boundaries"). What stays on the machine
is small and lives in nine places:

| Place                        | Scope                    | What it holds                                    |
| ---------------------------- | ------------------------ | ------------------------------------------------ |
| VS Code `SecretStorage`      | per OS user, per profile | Tokens and keys                                  |
| `globalState`                | per VS Code profile      | A few small flags                                |
| `workspaceState`             | per workspace            | Checkpoints, schedules, groups, grants           |
| Extension global storage     | per VS Code profile      | Journals, plugins, mailbox, global rules         |
| `<workspace>/.clawai/`       | per repository           | Project rules and policy (user content)          |
| VS Code settings             | user, machine, workspace | `clawAI.*` (84 settings in `package.json`)       |
| CLI state dir                | per OS user              | Thread ids, notes, plans (headless and SDK only) |
| Operating system temp folder | per OS user              | Short-lived scratch files                        |
| Playwright browser folder    | per OS user              | A Chromium the user installed                    |

Connection settings (`backendUrl`, environments, custom URLs) have `machine` scope, so a
repository cannot commit a settings file that points the agent at another backend
([accounts-and-sign-in](../features/accounts-and-sign-in.md)).

## SecretStorage

| Key                                            | Holds                                                                                | Written by                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `clawAI.session.v2.<sha256 of backend origin>` | Access and refresh token pair, revision, session id, account id, pending replacement | `src/core/session-vault.ts`                        |
| `clawAI.installationKey.v1.<scope>`            | This machine's signing key pair for one account on one backend (scope is a digest)   | `src/infrastructure/installation-key.ts`           |
| `clawAI.runtimeJournalEncryptionKey.v1`        | Key that encrypts run journals (AES-256-GCM)                                         | `src/infrastructure/vscode-run-journal-adapter.ts` |
| `clawai.mcp.oauth.<server>.<digest>`           | OAuth tokens for one MCP server                                                      | `src/services/mcp-oauth-service.ts`                |
| `clawai.mcp.oauth-client.<server>.<digest>`    | The OAuth client registered for one MCP server and issuer                            | `src/services/mcp-oauth-service-clients.ts`        |
| `clawai.mcp.oauth-secret.<server>.<digest>`    | A client secret the user typed for one MCP server                                    | `src/services/mcp-oauth-service-clients.ts`        |
| `clawai.mcp.credential.<server>.<digest>`      | A pasted token for one exact MCP server entry                                        | `src/services/mcp-credential-service.ts`           |
| `clawAI.telemetry.headers`                     | Headers for the user's OTLP collector                                                | `src/services/telemetry-header-store.ts`           |
| `clawAI.integrations.slackWebhookUrl`          | The Slack webhook URL (the URL is the credential)                                    | `src/services/slack-settings-command.ts`           |
| `clawAI.pairedDevice`                          | Credential of a paired device for remote control                                     | `src/services/remote-control-commands.ts`          |
| `clawAI.databaseProfileSecret.<profileId>`     | Connection string of a saved database profile                                        | `src/services/database-profile-vault.ts`           |

Local and Cloud keep separate sessions because the key holds a digest of the origin. Upgrading from
the old origin-agnostic key `clawAI.session` deletes it and needs one reconnect
([AUTHENTICATION](../../AUTHENTICATION.md)). A record that fails its schema is replaced by an empty
tombstone. A runner token is shown once and held in memory only
([sandbox-redaction-secrets](../features/sandbox-redaction-secrets.md)). Tokens never appear in
settings, URLs, logs, telemetry or diagnostics. Provider API keys are never stored here: they stay
on the backend.

## VS Code state

`globalState` (per profile). Keys are written in full:

| Key                                       | Holds                                                                         | Written by                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------ |
| `clawAI.chatEditorColumn`                 | Last editor column of the chat panel                                          | `src/extension.ts`                                     |
| `clawAI.pendingWindowHandoff`             | Thread to open in a new window (claimed once)                                 | `src/services/open-in-new-window-command.ts`           |
| `clawAI.channels.enabled`                 | Whether the channel inbox watcher is on                                       | `src/services/remote-channel-commands.ts`              |
| `clawAI.routineAccessApproval.v2.<key>`   | One boolean per workspace folder: "always allow routine access" (Manual mode) | `src/core/workspace-approval-memory.ts`                |
| `clawAI.connectionDefault.migrated.v1`    | One-time flag: the default connection was moved to Cloud                      | `src/services/connection-default-migration.ts`         |
| `clawAI.commandSandbox.offer.v1`          | `pending` or `done`: whether the command-sandbox offer was made               | `src/services/command-sandbox-offer.ts`                |
| `clawAI.chatBookmarks.v1`                 | Chat bookmarks (up to 200)                                                    | `src/services/chat-bookmark-store.ts`                  |
| `clawAI.diagnosticReportsConsent`         | The consent version the user agreed to for diagnostic reports                 | `src/services/features/diagnostic-reports-feature.ts`  |
| `clawAI.inlineCompletion.modelKey`        | The model picked for inline completion                                        | `src/services/inline-completion-controller.ts`         |
| `clawAI.inlineCompletion.usage`           | Today's inline-completion count                                               | `src/services/inline-completion-controller.ts`         |
| `clawAI.suggestNextPrompt.usage`          | Today's count of next-prompt suggestions                                      | `src/services/features/next-prompt-feature.ts`         |
| `clawAI.reviewedAutoMode.usage`           | Today's count of reviewed-auto-mode decisions                                 | `src/services/reviewed-auto-mode-service.ts`           |
| `clawAI.reviewedAutoMode.confirmed`       | The agreement the user confirmed for reviewed auto mode                       | `src/services/reviewed-auto-mode-service.ts`           |
| `clawAI.pullRequestReview.automaticToday` | Today's count of automatic pull-request reviews                               | `src/services/features/pull-request-review-feature.ts` |
| `clawAI.modelTeam.consent.v1`             | The user's consent for the model team                                         | `src/services/model-team-consent.ts`                   |

`workspaceState` (per workspace). Keys are written in full; the flagship key is lower case `clawai.` on purpose (that is how the code spells it):

| Key                                                                                          | Holds                                                                                        | Bound                                                                             |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `clawAI.checkpoints`                                                                         | File contents for restore                                                                    | newest 10, 4 MiB each                                                             |
| `clawAI.threadGroups`                                                                        | Named groups of conversations                                                                | 50 groups                                                                         |
| `clawAI.scheduledTasks`                                                                      | In-editor scheduled tasks                                                                    | 20 tasks, up to 100 runs each (default 10)                                        |
| `clawAI.externalOutputGrants.v1`                                                             | Granted external output folders                                                              | first 10 read; user revokes in More settings                                      |
| `clawAI.fastMode.previous`                                                                   | Settings that Fast mode replaced, to put back                                                | one pair                                                                          |
| `clawAI.runtimeBindings.v2`                                                                  | Run to workspace bindings                                                                    | last 100                                                                          |
| `clawAI.developmentServiceCheckpoints.v1`                                                    | Development-service checkpoints (`src/infrastructure/vscode-development-service-adapter.ts`) | _Unknown - ask the owner and record the answer._                                  |
| `clawai.runtime.flagship.checkpoints`                                                        | Flagship delivery stage checkpoints                                                          | one per delivery id                                                               |
| `clawAI.databaseProfiles.v1`                                                                 | Database profile labels (metadata only; secret is in SecretStorage)                          | _Unknown - ask the owner and record the answer._                                  |
| `clawAI.permissionModeChoice.v1`, `clawAI.agentModeChoice.v1`, `clawAI.routingModeChoice.v1` | The user's own permission, agent and routing mode choices, kept apart from settings          | one value each                                                                    |
| `clawAI.folderChoices.v1`                                                                    | Per-folder permission choices                                                                | one record per folder                                                             |
| `clawAI.goalMode.active`                                                                     | `true` while Goal mode is on; cleared when it ends                                           | one flag                                                                          |
| `clawAI.commentRequests.confirmedFolders.v1`                                                 | Folders where the user confirmed comment requests                                            | _Unknown - ask the owner and record the answer._                                  |
| `clawAI.browserEvidence.index`                                                               | Index of saved browser evidence                                                              | files expire after `clawAI.browserEvidence.retentionDays` (default 7, at most 30) |
| `clawAI.browserEvidence.oldFiles`                                                            | The user's answer about old evidence files                                                   | one record                                                                        |
| `clawAI.debugMode.record`                                                                    | The active debug-mode record                                                                 | one record                                                                        |
| `clawAI.pullRequestReview.records.v1`                                                        | Pull-request review records                                                                  | 300 records                                                                       |
| `clawAI.scopedRules.disabled`                                                                | Scoped rule files the user switched off                                                      | _Unknown - ask the owner and record the answer._                                  |
| `clawAI.specs.approvals.v1`                                                                  | Approvals of spec documents                                                                  | 200 records                                                                       |
| `clawAI.modelTeam.log.v1`                                                                    | Recent model-team activity                                                                   | 20 entries                                                                        |

The key suffix `.v1` or `.v2` is the main migration mechanism found for these keys; the one other is
the `clawAI.connectionDefault.migrated.v1` flag, which records a single settings migration. A new
persistent store needs a per-conversation key or an explicit reset, so a new thread never reads the
last task's state ([CI_FAILURES](../../CI_FAILURES.md), row 16).

## Extension global storage

All paths are under `context.globalStorageUri`:

| Path                                                      | Holds                                                                                        | Notes                                                                                                  |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `global-rules.md`, `global-skills.md`                     | Profile-wide guidance                                                                        | Opened by two commands; read before project rules.                                                     |
| `skills/`, `output-styles/`                               | Profile-wide slash commands and styles                                                       | A project file of the same name wins.                                                                  |
| `plugins/`, `plugin-state.json`, `plugin-provenance.json` | User-scope plugins, their switches and who signed them                                       | Nothing is written into a repository.                                                                  |
| `plugin-marketplaces/`                                    | Shallow clones of git marketplaces                                                           | One folder per URL and ref; deleted and cloned again on each refresh.                                  |
| `runtime-journals/<base64url run id>.journal`             | Encrypted run journals                                                                       | Key is profile-bound; do not copy between profiles.                                                    |
| `mailbox/inbox`, `mailbox/peers`                          | Cross-window messages and heartbeats                                                         | [ADR 0005](../../adr/0005-cross-window-mailbox.md)                                                     |
| `presence/`                                               | One small lease file per account (account hash, window id) so one window sends the heartbeat | Written by `src/infrastructure/presence-lease-file.ts`.                                                |
| `agent-worktrees/`                                        | Sub-agent git worktrees                                                                      | Created per task.                                                                                      |
| `browser-evidence/`                                       | Browser screenshots (`<report>/<id>.png`) and `report.json`                                  | Expire after `clawAI.browserEvidence.retentionDays`.                                                   |
| `diagnostic-reports/`                                     | Queue of diagnostic reports waiting to be sent                                               | Only with consent; cleared under zero retention.                                                       |
| `import-receipts/`                                        | Receipts of imports from other coding agents                                                 | Lets an import be undone.                                                                              |
| `project-memory/<hash>.json`                              | Short project memory notes for one workspace                                                 | 50 notes, 500 characters each, 16 KiB; never saved under zero retention.                               |
| `sub-agent-diagnostics.log`                               | Redacted sub-agent status lines                                                              | Appended with no size cap and no rotation (`src/infrastructure/vscode-sub-agent-diagnostics-sink.ts`). |

The run journal records a fingerprint (account, workspace, target, policy, git head), invocation
states, budget use and a recovery capsule ([runtime-v2-runs](../features/runtime-v2-runs.md)).

## The `.clawai/` folder in a workspace

This folder is project content, safe to commit when it holds no secrets. It may only narrow what
the agent can do ([context-and-clawai-folder](../features/context-and-clawai-folder.md),
[CLAWAI_FOLDER_SPEC](../../CLAWAI_FOLDER_SPEC.md)).

| Path                                                                        | Written by                                                                       |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `<workspace>/.clawai/rules.md`, `architecture.md`, `memory.md`, `ignore`    | User; **Initialize .clawai** creates missing files only                          |
| `<workspace>/.clawai/context/*`, `skills/*`, `prompts/*`, `output-styles/*` | User; Initialize creates a starter set of `context`, `skills` and `prompts` only |
| `<workspace>/.clawai/rules/*`                                               | User; scoped rules that apply to some paths                                      |
| `<workspace>/.clawai/policies/policy.json`                                  | User; narrows what the agent may do; a schema gives editor validation            |
| `<workspace>/.clawai/agents/agents.json`, `agents/<name>.md`                | User; presets and file-defined sub-agents; `agents.json` has a schema            |
| `<workspace>/.clawai/mcp.json`                                              | User, or an import (`clawai import`, approval needed); has a schema              |
| `<workspace>/.clawai/workflows/*.json`                                      | User, or the agent (`save`, approval needed)                                     |
| `<workspace>/.clawai/specs/<name>/`                                         | The specifications flow, each step approved by the user                          |
| `<workspace>/.clawai/plugins/`                                              | Workspace-scope plugin installs                                                  |
| `<workspace>/.clawai/worktrees/`                                            | Session worktrees (`src/core/session-worktree.ts`)                               |

Notes, plans, mailbox and journals are deliberately not here, so they cannot be committed.

## CLI and SDK state

Outside VS Code, state lives in `CLAW_STATE_DIR`, else `~/.clawai` ([HEADLESS](../../HEADLESS.md)):

| Path                         | Holds                                                                | Bound                                            |
| ---------------------------- | -------------------------------------------------------------------- | ------------------------------------------------ |
| `headless-threads.json`      | Thread ids for `--continue`, mode 0600                               | newest 100 entries                               |
| `notes/<hash>.json`          | `workspace.notes`, redacted, mode 0600                               | 200 notes, 64 KB per conversation                |
| `plan/<hash>.json`           | `task.plan`, mode 0600                                               | 30 steps, 64 KB                                  |
| `project-memory/<hash>.json` | Project memory notes (same store the editor keeps in global storage) | 50 notes, 500 characters each, 16 KiB            |
| `team/<run>/<name>`          | Worktree of an `agent.team` child                                    | Removed when the child ends                      |
| `orchestrate/<run id>/`      | Report of a `clawai orchestrate` run                                 | _Unknown - ask the owner and record the answer._ |
| `import-receipts/`           | Receipts of `clawai import` (default `~/.clawai/import-receipts`)    | Lets `clawai import --undo` work                 |
| `ssh-hosts.json`             | The servers `ssh.read` may look at (user-written, in `~/.clawai`)    | Read only, your home only                        |

`mcp-tokens.json` is not in the state dir. It holds MCP OAuth tokens (mode 0600, 1 MiB read limit) in
the per-user config dir: `%APPDATA%\clawai`, `~/Library/Application Support/clawai` or
`$XDG_CONFIG_HOME/clawai` (else `~/.config/clawai`); `CLAW_CONFIG_DIR` replaces the folder
(`src/headless/mcp/mcp-token-file.ts`). The CLI reads its sign-in from `CLAW_TOKEN`, `CLAW_REFRESH_TOKEN` or an
email and password; this page found no file that stores those.

## Temporary files and logs

| Where                                      | What                                                       | Cleanup found in code                                                                                                                          |
| ------------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `<tmp>/clawai-vscode-session-locks/*.lock` | Cross-window lock for token refresh                        | File removed on release; a lock older than 10 minutes or owned by a dead process is taken over. The folder stays (`src/core/session-lock.ts`). |
| `<tmp>/clawai-browser/<8 hex>`             | Browser tool scratch folder (headless and SDK screenshots) | None found in `src/sdk/browser-tool.ts`; the folder is left for the OS to clear.                                                               |
| `<tmp>/claw-watch-*`                       | `process.watch` logs                                       | Removed on dispose                                                                                                                             |
| `<tmp>/claw-git-message-*`                 | One commit message file                                    | Removed after the command                                                                                                                      |
| `<tmp>/clawai-elevation-*`                 | Elevation helper files                                     | Removed in a `finally`                                                                                                                         |
| `<tmp>/claw-ssh-*`                         | `ssh.read` scratch files                                   | Removed in a `finally`                                                                                                                         |
| `<tmp>/clawai-egress-*`                    | Socket folder of the command egress proxy                  | Removed when the proxy stops and on process exit                                                                                               |

Logs go to the VS Code output channel **ClawAI**, redacted, with debug lines following the host log
level. **ClawAI: Show Logs** opens it. There is no ClawAI log file except the sub-agent one in global storage, which has no size cap.

## Retention and deletion

| Item             | Retention                                                                        | How it goes away                                                                                      |
| ---------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Tokens           | Until logout                                                                     | **Log Out** clears the origin's record, then calls the backend (best effort)                          |
| Checkpoints      | Newest 10                                                                        | Overwritten; cleared by command; memory only under zero retention                                     |
| Run journals     | No automatic expiry in code (`src/infrastructure/vscode-run-journal-adapter.ts`) | `runtime.journal` `delete`; closing the window under zero retention                                   |
| Mailbox messages | 10 minutes unread; heartbeat every 10 s, window hidden after 30 s                | Swept by the store on each heartbeat (`src/infrastructure/cross-window-mailbox-store.ts`)             |
| Notes and plans  | Per conversation; a new thread starts empty                                      | Delete the state dir files (CLI and SDK only)                                                         |
| Git marketplaces | One clone per URL and ref                                                        | Deleted and cloned again on the next refresh                                                          |
| Browser evidence | `clawAI.browserEvidence.retentionDays`, default 7, at most 30                    | Expired by the evidence store (`src/services/browser-evidence-store.ts`)                              |
| Sub-agent log    | No expiry, no size cap                                                           | Delete the file by hand                                                                               |
| Everything local | Until uninstall                                                                  | Whether VS Code removes global storage on uninstall: _Unknown - ask the owner and record the answer._ |

[MIGRATION_0.40](../../MIGRATION_0.40.md) advises revoking grants and removing journals before
uninstall when local retention is not wanted. The repository documents no backup of local state.
Conversation history is server-side; its backup is the backend owner's concern.

## What is sent to the backend

Sent to the chosen ClawAI origin only ([privacy-and-security](../../guide/privacy-and-security.md)):

- Messages and the workspace context chosen for each request (the receipt shows which files).
- Attachments through `POST /files/upload`. Chat bodies carry backend file ids, never raw bytes.
- Tool results of a Runtime V2 run, and browser screenshots as uploaded files.
- A credential-free `repositoryRef` (name, remote URL, branch) on thread create, only when the
  workspace has a git remote.
- Runner and session registration: host name, platform, agent version.
- Artifacts, at most 1 MiB, scrubbed and secret re-scanned on the exact bytes.
- PDFs, audio and video for text extraction. Transcription is billed and never retried blindly.
- Feedback, only after the user reads the report. It has no prompts, paths or code.

Sent elsewhere only when the user sets it up: Slack, the OTLP collector, `gh`, MCP servers and plugin
catalogs ([integrations](../integrations/README.md)).

## What never leaves the machine

- The account password (sign-in happens in the browser) and provider API keys.
- Files that look like credentials (`.env`, key files, `passwords.csv`): denied to context, tools
  and attachments by name.
- The model's reasoning text. Only the fact that it thought is shown.
- Checkpoint contents (kept local on purpose, so an undo never uploads files), notes and plans
  (written outside the workspace).
- MCP OAuth tokens, other than to the MCP server they belong to.
- Environment variables outside a short allowlist, and photo location and device data (stripped
  before upload).

Redaction (`src/core/redaction.ts`) masks bearer values, URL credentials, sensitive query
parameters, cookies, key blocks, JWT shapes, vendor key formats and `NAME_TOKEN=value` lines in
logs, transcripts, diagnostics, feedback, spans, terminal output and CLI output.

**Zero retention** (`clawAI.zeroDataRetention`, or an organization ceiling of 0 days): every request
carries `X-Claw-Zero-Retention: 1`. These routes are refused locally with a 403: file upload
(`POST /files/upload`), artifact publish (`POST /artifacts`), share (`POST` and `PATCH` of
`/chat-threads/:id/share`), compare (`POST /chat-messages/parallel`), branch
(`POST /chat-threads/:id/branch`) and file creation (`POST /file-generations/export`)
(`src/core/zero-retention.constants.ts`). Journals and checkpoints stay in memory, project memory is
not saved, cross-window mail stops and diagnostic reports are cleared ([zero-retention-privacy](../features/zero-retention-privacy.md)).
The backend half (redaction after a turn) cannot be verified from this repository.

## Gaps and open questions

The "Always allow in this workspace" grant (routine access, Manual mode) is stored in `globalState`,
not `workspaceState`: `src/extension.ts` builds `WorkspaceApprovalMemory` on `context.globalState`,
and `src/core/workspace-approval-memory.ts` puts the folder key inside the key name. The effect is per
folder; the storage is per profile. [SECURITY](../../SECURITY.md) says the same in its routine-access
paragraph. Its other grants (external output folders) really are `workspaceState`.

How long does the backend keep threads, messages and files? (Not in this repository.)
_Unknown - ask the owner and record the answer._

Does VS Code remove the extension's global storage on uninstall?
_Unknown - ask the owner and record the answer._

Answered from code: run journals have no automatic expiry, `sub-agent-diagnostics.log` has no size
cap, and the browser scratch folder in the OS temp folder is never deleted by the extension. Should
any of these get a limit? _Unknown - ask the owner and record the answer._

Review when: a key is added to or removed from `SecretStorage`, `globalState` or `workspaceState`, a
bound or a folder under global storage or `.clawai/` changes, the number of `clawAI.*` settings in
`package.json` changes, or the zero-retention route list changes.

Last verified: 2026-12-24 against version 1.148.0.
