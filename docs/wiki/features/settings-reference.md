# Settings reference

> Settings of the ClawAI Coding Agent (`package.json` `contributes.configuration`). The manifest of 1.161.0 has 99; this page lists 87, the rest are not listed yet. For each: the real id, the type, the default, the scope and the page that explains it.
> Search `clawAI` in Settings (`Ctrl+,`). Most can also be changed from the chat box under **More settings**. Friendly walk-through: [the settings guide](../../guide/settings.md).

## How to read this page

- **Scope** is where the editor lets the setting be set: `machine` and `application` settings come from your user settings (or this machine) only, so a cloned repository cannot change them.
  `resource` and `window` settings can also be set per workspace folder.
- Every setting that switches on spending, sending or watching (reviewed auto mode, CI watch, pull request review, model team, inline completion, comment requests, create files, create media,
  editor readers, failure reports, ClawAI connections) is **off by default** and is read from user settings only.
- Secrets are never settings. The older `clawAI.backendUrl` and `clawAI.telemetryHeaders` stay only for older setups and are moved or ignored: use the connection screen and **ClawAI: Set Telemetry Headers**.
- The commands that go with these settings: [commands reference](commands-reference.md).

## Counts

- Settings in the manifest: 99. Listed here: 87.
- Off by default in the manifest (boolean `false`): 27.

## Connection to ClawAI

| Setting                      | Type                               | Default                | Scope   | What it does                                                                       | Page                                            |
| ---------------------------- | ---------------------------------- | ---------------------- | ------- | ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| `clawAI.backendUrl`          | string                             | `"https://claw-ai.co"` | machine | ClawAI backend origin. Tokens and credentials must not be included in this URL.    | [accounts-and-sign-in](accounts-and-sign-in.md) |
| `clawAI.backendEnvironment`  | string: `LOCAL`, `CLOUD`, `CUSTOM` | `"CLOUD"`              | machine | Choose the cloud, local, or custom ClawAI backend.                                 | [accounts-and-sign-in](accounts-and-sign-in.md) |
| `clawAI.backendCustomUrl`    | string                             | `""`                   | machine | Custom ClawAI backend URL used when the backend environment is Custom.             | [accounts-and-sign-in](accounts-and-sign-in.md) |
| `clawAI.frontendEnvironment` | string: `LOCAL`, `CLOUD`, `CUSTOM` | `"CLOUD"`              | machine | Choose the cloud, local, or custom ClawAI frontend used for browser authorization. | [accounts-and-sign-in](accounts-and-sign-in.md) |
| `clawAI.frontendCustomUrl`   | string                             | `""`                   | machine | Custom ClawAI frontend URL used when the frontend environment is Custom.           | [accounts-and-sign-in](accounts-and-sign-in.md) |
| `clawAI.requestTimeoutMs`    | number                             | `60000`                | machine | Maximum duration for a backend request in milliseconds.                            | [accounts-and-sign-in](accounts-and-sign-in.md) |

## Models, effort and long conversations

| Setting                                      | Type                                                                                                         | Default     | Scope    | What it does                                                                                                                  | Page                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `clawAI.routingMode`                         | string: `AUTO`, `MANUAL_MODEL`, `LOCAL_ONLY`, `PRIVACY_FIRST`, `LOW_LATENCY`, `HIGH_REASONING`, `COST_SAVER` | `"AUTO"`    | resource | How the backend picks a model: automatic, a named strategy, or one you select yourself.                                       | [models-routing-compare](models-routing-compare.md) |
| `clawAI.selectedModel`                       | string                                                                                                       | `""`        | resource | Manual model selection encoded as provider:model.                                                                             | [models-routing-compare](models-routing-compare.md) |
| `clawAI.fallbackModels`                      | array                                                                                                        | `[]`        | resource | Models to switch to, in order, when the selected model stays rate limited (HTTP 429).                                         | [provider-outages](provider-outages.md)             |
| `clawAI.effortMode`                          | string: `LOW`, `MEDIUM`, `HIGH`, `MAX`, `XHIGH`, `ULTRA`                                                     | `"ULTRA"`   | resource | How much a run may spend: model turns, tool calls, wall clock and output size.                                                | [runtime-v2-runs](runtime-v2-runs.md)               |
| `clawAI.modelEffort`                         | string: `MINIMAL`, `LOW`, `MEDIUM`, `HIGH`, `XHIGH`, `MAX`                                                   | unset       | resource | How hard the model itself thinks. Nothing is sent until you pick.                                                             |
| `clawAI.speedMode`                           | string: `1X`, `1.5X`, `2X`                                                                                   | `"1X"`      | resource | How many workspace metadata lookups run at once while building context.                                                       | [runtime-v2-runs](runtime-v2-runs.md)               |
| `clawAI.agentMode`                           | string: `AUTO`, `PLAN`                                                                                       | `"AUTO"`    | resource | Choose automatic execution or read-only planning.                                                                             | [runtime-v2-runs](runtime-v2-runs.md)               |
| `clawAI.autoCompact`                         | string: `off`, `prompt`, `automatic`                                                                         | `"prompt"`  | resource | What to do when a conversation is nearly too long to continue: nothing, offer to summarize it, or summarize it automatically. | [long-sessions-recovery](long-sessions-recovery.md) |
| `clawAI.outputStyle`                         | string                                                                                                       | `"default"` | resource | How answers are written: default, concise, explanatory, learning, or a style this workspace defines.                          | [knowledge-notes-memory](knowledge-notes-memory.md) |
| `clawAI.chat.useRuntimeV2`                   | boolean                                                                                                      | `true`      | machine  | Use the newer agent engine for chat, `@clawai` and the edit commands; it can be turned off again for one release.             | [runtime-v2-runs](runtime-v2-runs.md)               |
| `clawAI.notifications.suppressLimitRefusals` | boolean                                                                                                      | `false`     | resource | Show a limit-refusal notice (rate limit, quota, spent credit) in the status bar instead of a popup.                           | [billing-usage-receipts](billing-usage-receipts.md) |

## Approval and protection

| Setting                                      | Type                                                                         | Default | Scope       | What it does                                                                                                                                                  | Page                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------------- | ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `clawAI.permissionMode`                      | string: `PLAN`, `ASK`, `AUTO_EDIT`, `AUTONOMOUS_SCOPED`, `ENTERPRISE_LOCKED` | `"ASK"` | resource    | How much ClawAI asks before acting. In Auto Edit and Autonomous Scoped, an agent run can apply workspace edits without asking you to review them first.       | [permission-modes-approvals](permission-modes-approvals.md) |
| `clawAI.protectedPaths`                      | array                                                                        | `[]`    | machine     | More files and folders the agent must always ask about before writing to them, in every mode.                                                                 | [protected-paths](protected-paths.md)                       |
| `clawAI.autosave`                            | string: `off`, `before-edit`                                                 | `"off"` | resource    | Save unsaved changes to the files an edit touches before ClawAI reviews them.                                                                                 | [edits-review-undo](edits-review-undo.md)                   |
| `clawAI.reviewedAutoMode.enabled`            | boolean                                                                      | `false` | application | Let a second model answer ordinary approvals, such as editing a file or running the tests.                                                                    | [reviewed-auto-mode](reviewed-auto-mode.md)                 |
| `clawAI.reviewedAutoMode.model`              | string                                                                       | `""`    | application | The model that reviews actions. Choose it with the command "Let Another Model Approve Routine Actions"; a value typed here does nothing until you confirm it. | [reviewed-auto-mode](reviewed-auto-mode.md)                 |
| `clawAI.reviewedAutoMode.maxQuestionsPerDay` | integer                                                                      | `200`   | application | The most questions per day the reviewer model may be asked on this computer.                                                                                  | [reviewed-auto-mode](reviewed-auto-mode.md)                 |

## Command sandbox

| Setting                              | Type                                                      | Default  | Scope   | What it does                                                                                                         | Page                                                      |
| ------------------------------------ | --------------------------------------------------------- | -------- | ------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `clawAI.commandSandbox.mode`         | string: `off`, `auto`, `bubblewrap`, `seatbelt`, `docker` | `"auto"` | machine | Sandbox for agent shell commands. auto (default): the strongest one this computer has, else none. off: bounded only. | [sandbox-redaction-secrets](sandbox-redaction-secrets.md) |
| `clawAI.commandSandbox.dockerImage`  | string                                                    | `""`     | machine | Container image used when the command sandbox is docker (or auto finds no OS sandbox).                               | [sandbox-redaction-secrets](sandbox-redaction-secrets.md) |
| `clawAI.commandSandbox.allowNetwork` | boolean                                                   | `false`  | machine | Allow network access inside the command sandbox.                                                                     | [sandbox-redaction-secrets](sandbox-redaction-secrets.md) |
| `clawAI.commandSandbox.allowedHosts` | array                                                     | `[]`     | machine | Sites a sandboxed command may reach when network access is allowed, such as registry.npmjs.org or *.example.com.     | [sandbox-redaction-secrets](sandbox-redaction-secrets.md) |
| `clawAI.commandSandbox.deniedHosts`  | array                                                     | `[]`     | machine | Sites a sandboxed command may never reach, even when they are also allowed.                                          | [sandbox-redaction-secrets](sandbox-redaction-secrets.md) |

## Tools the agent may use

| Setting                              | Type    | Default | Scope   | What it does                                                                                                                                                                                           | Page                                                        |
| ------------------------------------ | ------- | ------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `clawAI.tools.shellEnabled`          | boolean | `false` | machine | Let the agent run scripts in a real shell, for pipes, && and redirects.                                                                                                                                | [tool-command-shell-process](tool-command-shell-process.md) |
| `clawAI.tools.shellDeny`             | array   | `[]`    | machine | Extra patterns (regular expressions) that make the shell tool refuse a script, on top of the built-in safety screen.                                                                                   | [tool-command-shell-process](tool-command-shell-process.md) |
| `clawAI.tools.httpAllowHosts`        | array   | `[]`    | machine | Web servers the agent may send requests to with the HTTP tool, such as localhost:3000 or *.example.com.                                                                                                | [tool-http](tool-http.md)                                   |
| `clawAI.tools.contractChecksEnabled` | boolean | `false` | machine | Let the agent check an API against an OpenAPI or Postman file in the workspace.                                                                                                                        | [tool-contract](tool-contract.md)                           |
| `clawAI.tools.editorEnabled`         | boolean | `false` | machine | Let the agent look at what you have in the editor: open files, the selection, the Problems panel, the last terminal commands with their output, and a debugged program that is paused at a breakpoint. | [editor-readers](editor-readers.md)                         |
| `clawAI.tools.createFilesEnabled`    | boolean | `true`  | machine | Let ClawAI turn text into finished documents in your workspace, such as PDF, Word, Excel or PowerPoint.                                                                                                | [file-creation](file-creation.md)                           |
| `clawAI.tools.mediaCreationEnabled`  | boolean | `true`  | machine | Let the ClawAI agent create images, audio and short videos in your workspace with models of your account.                                                                                              | [media-creation](media-creation.md)                         |
| `clawAI.git.runRepositoryHooks`      | boolean | `false` | machine | Let the repository's own git hooks run when the agent commits, merges or pushes in a trusted workspace.                                                                                                | [tool-git](tool-git.md)                                     |
| `clawAI.afterEdit.checkProblems`     | boolean | `true`  | machine | After the agent edits a file, tell it about the errors its edit added (from the editor's language servers and linters).                                                                                | [after-edit-checks](after-edit-checks.md)                   |
| `clawAI.afterEdit.format`            | boolean | `false` | machine | Format each file the agent changed with your own formatter in VS Code, in the same undo step.                                                                                                          | [after-edit-checks](after-edit-checks.md)                   |

## Browser tool

| Setting                                | Type                                              | Default      | Scope    | What it does                                                                                                                                 | Page                                    |
| -------------------------------------- | ------------------------------------------------- | ------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `clawAI.browserOrigins`                | array                                             | `[]`         | resource | Extra site origins the browser tool may open without asking, such as your own development server.                                            | [tool-browser](tool-browser.md)         |
| `clawAI.browser.engine`                | string: `chromium`, `chrome`, `msedge`, `firefox` | `"chromium"` | machine  | The browser the agent tests pages with when it does not name one.                                                                            | [tool-browser](tool-browser.md)         |
| `clawAI.browserEvidence.retentionDays` | integer                                           | `7`          | machine  | How many days browser check reports, screenshots and other files saved by the agent's browser stay on this computer before they are deleted. | [browser-evidence](browser-evidence.md) |

## Context, rules and memory

| Setting                           | Type                           | Default     | Scope       | What it does                                                                                                                               | Page                                                      |
| --------------------------------- | ------------------------------ | ----------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `clawAI.maxContextBytes`          | number                         | `200000`    | resource    | Maximum total UTF-8 bytes collected as workspace context.                                                                                  | [context-and-clawai-folder](context-and-clawai-folder.md) |
| `clawAI.maxContextFiles`          | number                         | `40`        | resource    | Maximum files collected as workspace context.                                                                                              | [context-and-clawai-folder](context-and-clawai-folder.md) |
| `clawAI.exclude`                  | array                          | _see below_ | resource    | Glob patterns excluded from workspace context.                                                                                             | [context-and-clawai-folder](context-and-clawai-folder.md) |
| `clawAI.loadKnowledge`            | boolean                        | `true`      | resource    | Put a short summary of the workspace's CLAUDE.md or AGENTS.md in front of each agent run, so the agent starts knowing the project's rules. | [knowledge-notes-memory](knowledge-notes-memory.md)       |
| `clawAI.scopedRules`              | string: `all`, `clawai`, `off` | `"all"`     | machine     | Which rule files ClawAI loads when a file they are for comes into play.                                                                    | [scoped-rules](scoped-rules.md)                           |
| `clawAI.projectMemorySuggestions` | boolean                        | `true`      | application | Let the agent suggest one short project note after a run.                                                                                  | [knowledge-notes-memory](knowledge-notes-memory.md)       |
| `clawAI.agent.autoContinueMax`    | number                         | `10`        | application | How many times in a row the panel carries a run on by itself while work is still unfinished (0 to 100).                                    | [settings guide](../../guide/settings.md)                 |

## Panel and display

| Setting                             | Type                    | Default  | Scope       | What it does                                                                                                            | Page                                                              |
| ----------------------------------- | ----------------------- | -------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `clawAI.viewDensity`                | string: `full`, `focus` | `"full"` | resource    | Show the whole cockpit, or only the conversation and composer.                                                          | [webview-views-commands](webview-views-commands.md)               |
| `clawAI.historyLimit`               | number                  | `50`     | window      | Maximum recent conversations shown by the extension.                                                                    | [webview-views-commands](webview-views-commands.md)               |
| `clawAI.codeLensEnabled`            | boolean                 | `false`  | resource    | Shows "Explain", "Generate tests" and "Document" as CodeLens above the first line of every file.                        | [webview-views-commands](webview-views-commands.md)               |
| `clawAI.reviewAllChanges.notice`    | boolean                 | `true`   | application | Show a notice with a Review changes button when a run has changed files.                                                | [review-all-changes](review-all-changes.md)                       |
| `clawAI.suggestNextPrompt`          | boolean                 | `false`  | application | After an answer, ask the model one extra question for a suggested next message and show it above the empty message box. | [next-prompt-and-side-question](next-prompt-and-side-question.md) |
| `clawAI.suggestNextPromptMaxPerDay` | integer                 | `50`     | application | The most next-message suggestions per day on this computer.                                                             | [next-prompt-and-side-question](next-prompt-and-side-question.md) |

## Privacy and diagnostics

| Setting                    | Type    | Default | Scope       | What it does                                                                                                                                                                                            | Page                                                                |
| -------------------------- | ------- | ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `clawAI.zeroDataRetention` | boolean | `false` | application | Zero data retention: run journals and checkpoints stay in memory for this session only, every request asks the backend not to retain content, and uploads, published pages and chat shares are refused. | [zero-retention-privacy](zero-retention-privacy.md)                 |
| `clawAI.diagnosticReports` | boolean | `false` | machine     | Send reports about failed runs to ClawAI, after you agree on the consent screen.                                                                                                                        | [failure-reports](failure-reports.md)                               |
| `clawAI.telemetryEndpoint` | string  | `""`    | machine     | OTLP traces endpoint to send run spans to, such as your own collector.                                                                                                                                  | [telemetry-diagnostics-feedback](telemetry-diagnostics-feedback.md) |
| `clawAI.telemetryHeaders`  | object  | `{}`    | machine     | Deprecated. Telemetry headers are kept in the OS keychain: run ClawAI: Set Telemetry Headers.                                                                                                           | [telemetry-diagnostics-feedback](telemetry-diagnostics-feedback.md) |

## Extending: MCP, plugins and hooks

| Setting                            | Type                             | Default  | Scope       | What it does                                                                                                                                                                                                   | Page                              |
| ---------------------------------- | -------------------------------- | -------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `clawAI.mcpServers`                | object                           | `{}`     | application | User-level MCP servers, by name. Each is either a local server (`command`, `args`, `env`, `cwd`) or a remote one (`url`, optional `headers` and `oauth`).                                                      | [mcp](mcp.md)                     |
| `clawAI.hooks`                     | array                            | `[]`     | machine     | Commands to run at points in a run. Configured here rather than in `.clawai` on purpose: a hook runs a command, and reading one from workspace content would make cloning a repository enough to execute code. | [plugins-hooks](plugins-hooks.md) |
| `clawAI.pluginMarketplaces`        | array                            | `[]`     | application | Plugin marketplaces to browse: an https URL of a `clawai-marketplace.json` catalog, a `git+https://…#ref` repository that is cloned shallowly, or a local folder that contains one.                            | [plugins-hooks](plugins-hooks.md) |
| `clawAI.trustedPluginPublishers`   | object                           | `{}`     | application | Publishers whose plugin signatures are trusted: a publisher id mapped to a base64 Ed25519 public key (raw 32 bytes or SPKI DER).                                                                               | [plugins-hooks](plugins-hooks.md) |
| `clawAI.allowPrivatePluginSources` | boolean                          | `false`  | machine     | Allow plugin marketplaces, plugin downloads and git marketplace clones from private, loopback, link-local and intranet addresses.                                                                              | [plugins-hooks](plugins-hooks.md) |
| `clawAI.pluginSignaturePolicy`     | string: `off`, `warn`, `require` | `"warn"` | application | What to do with a marketplace plugin that has no valid signature from a trusted publisher: `off` does not check, `warn` installs it with a warning and an Unsigned badge, `require` refuses it.                | [plugins-hooks](plugins-hooks.md) |

## Off-by-default features

| Setting                                     | Type    | Default | Scope       | What it does                                                                                               | Page                                                          |
| ------------------------------------------- | ------- | ------- | ----------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `clawAI.inlineCompletion.enabled`           | boolean | `false` | application | Experimental: suggests code at the cursor as you type; press Tab to accept.                                | [inline-completion](inline-completion.md)                     |
| `clawAI.inlineCompletion.maxRequestsPerDay` | integer | `50`    | application | The most inline completion requests per day on this computer.                                              | [inline-completion](inline-completion.md)                     |
| `clawAI.commentRequests.enabled`            | boolean | `false` | application | Start ClawAI from a code comment. Type a line comment that ends in AI!                                     | [comment-requests](comment-requests.md)                       |
| `clawAI.followAgent.enabled`                | boolean | `false` | machine     | Open each file the agent reads or changes in a preview tab, at the right lines, without taking your focus. | [follow-agent-and-keep-awake](follow-agent-and-keep-awake.md) |
| `clawAI.keepAwake.enabled`                  | boolean | `false` | machine     | Keep this computer awake while the agent works, for at most 4 hours at a time.                             | [follow-agent-and-keep-awake](follow-agent-and-keep-awake.md) |

## Desktop control

| Setting                            | Type    | Default | Scope       | What it does                                                                                   | Page                                |
| ---------------------------------- | ------- | ------- | ----------- | ---------------------------------------------------------------------------------------------- | ----------------------------------- |
| `clawAI.desktopUse.enabled`        | boolean | `true`  | application | Operate an app inside a separate container. Needs a desktop image and the server's permission. | [desktop-screen](desktop-screen.md) |
| `clawAI.desktopUse.image`          | string  | `""`    | application | The container image; empty uses the pinned one.                                                | [desktop-screen](desktop-screen.md) |
| `clawAI.desktopUse.allowTerminals` | boolean | `false` | application | Let desktop control use terminal windows inside its container.                                 | [desktop-screen](desktop-screen.md) |

## Second opinions

| Setting                       | Type    | Default  | Scope   | What it does                                                                      | Page                        |
| ----------------------------- | ------- | -------- | ------- | --------------------------------------------------------------------------------- | --------------------------- |
| `clawAI.modelTeam.enabled`    | boolean | `false`  | machine | After each agent run that changes files, let the helper models review the change. | [model-team](model-team.md) |
| `clawAI.modelTeam.helpers`    | array   | `[]`     | machine | The helper models, at most two. Chosen with the command "Set Up Model Team".      | [model-team](model-team.md) |
| `clawAI.modelTeam.maxCalls`   | integer | `2`      | machine | The most helper questions one review may ask.                                     | [model-team](model-team.md) |
| `clawAI.modelTeam.maxTokens`  | integer | `120000` | machine | The most tokens one review may use, estimated from text length.                   | [model-team](model-team.md) |
| `clawAI.modelTeam.maxRounds`  | integer | `1`      | machine | How many rounds of questions one review may have, at most two.                    | [model-team](model-team.md) |
| `clawAI.modelTeam.maxSeconds` | integer | `300`    | machine | The most seconds one review may take.                                             | [model-team](model-team.md) |

## Pull requests and CI

| Setting                                       | Type    | Default | Scope       | What it does                                                                                                 | Page                                          |
| --------------------------------------------- | ------- | ------- | ----------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| `clawAI.ciWatch.enabled`                      | boolean | `false` | machine     | Allow watching the CI checks of a pull request or branch and starting fix runs when they fail.               | [ci-watch](ci-watch.md)                       |
| `clawAI.ciWatch.maxAttempts`                  | integer | `3`     | machine     | The most fix runs one CI watch may start.                                                                    | [ci-watch](ci-watch.md)                       |
| `clawAI.ciWatch.timeLimitMinutes`             | integer | `120`   | machine     | The most minutes one CI watch may last, waiting and fixing together.                                         | [ci-watch](ci-watch.md)                       |
| `clawAI.pullRequestReview.enabled`            | boolean | `false` | machine     | Look for GitHub pull requests that wait for your review, with your own gh sign-in, and offer to review them. | [pull-request-review](pull-request-review.md) |
| `clawAI.pullRequestReview.autoStart`          | boolean | `false` | machine     | Start the read-only review by itself when a pull request waits for you, up to the daily limit below.         | [pull-request-review](pull-request-review.md) |
| `clawAI.pullRequestReview.intervalMinutes`    | number  | `15`    | machine     | Minutes between two checks for pull requests.                                                                | [pull-request-review](pull-request-review.md) |
| `clawAI.pullRequestReview.maxAutomaticPerDay` | integer | `10`    | application | The most pull request reviews that may start by themselves per day on this computer.                         | [pull-request-review](pull-request-review.md) |

## Worktrees

| Setting                            | Type    | Default | Scope   | What it does                                                                                                                                              | Page                                                |
| ---------------------------------- | ------- | ------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `clawAI.worktree.copyIgnoredFiles` | boolean | `false` | machine | When the agent makes a git worktree, offer to copy the git-ignored files that the repository's .worktreeinclude file names (same patterns as .gitignore). | [worktrees-ready-to-run](worktrees-ready-to-run.md) |
| `clawAI.worktree.copySecretFiles`  | boolean | `false` | machine | Let the list of ignored files for a new worktree also include files that look like secrets, such as .env files and keys.                                  | [worktrees-ready-to-run](worktrees-ready-to-run.md) |
| `clawAI.worktree.setupCommand`     | array   | `[]`    | machine | A command to run inside each new agent worktree, for example to install dependencies.                                                                     | [worktrees-ready-to-run](worktrees-ready-to-run.md) |

## Connections of your ClawAI account

| Setting                               | Type    | Default | Scope   | What it does                                                                                           | Page                                        |
| ------------------------------------- | ------- | ------- | ------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| `clawAI.connections.useClawAiAccount` | boolean | `false` | machine | Let the agent use the platforms you connected in your ClawAI account (GitHub, Slack, Jira and others). | [clawai-connections](clawai-connections.md) |

## Defaults that are lists

- `clawAI.exclude`: `**/.git/**`, `**/node_modules/**`, `**/dist/**`, `**/build/**`, `**/coverage/**`, `**/.env*`, `**/*secret*`, `**/*credential*`. Secret-looking files stay excluded whatever this list says.
- Every other list or object setting (`clawAI.fallbackModels`, `clawAI.hooks`, `clawAI.mcpServers`, `clawAI.protectedPaths`, `clawAI.pluginMarketplaces`, `clawAI.trustedPluginPublishers`, `clawAI.browserOrigins`, `clawAI.tools.httpAllowHosts`, `clawAI.tools.shellDeny`, `clawAI.commandSandbox.allowedHosts`, `clawAI.commandSandbox.deniedHosts`, `clawAI.worktree.setupCommand`, `clawAI.modelTeam.helpers`, `clawAI.telemetryHeaders`) is empty by default.

## Where the code and tests are

- Settings are read through `src/services/configuration-service.ts` (with `configuration-service.constants.ts` and `.types.ts`). A feature that must ignore workspace values reads the user value only, with `userSetting` in `src/services/feature-settings.ts`.
- Tests: `tests/unit/contributed-commands.test.ts` (no setting name sits inside another one, which the editor cannot store), `tests/unit/configuration-service.test.ts`, `tests/unit/configuration-service-folder-scope.test.ts`; `npm run package:audit` checks the manifest.
- Descriptions are translated in 12 languages: [localization-accessibility](localization-accessibility.md).

## Review when

- A setting is added, renamed, removed or gets another default or scope in `package.json`: rebuild this table from `contributes.configuration`.
- A limit becomes a setting or a setting becomes a constant.

Last verified: 2026-12-24 against version 1.148.0.
