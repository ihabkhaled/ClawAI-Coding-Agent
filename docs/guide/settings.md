# Settings

Open **Settings** (`Ctrl+,`) and search for `clawAI`. Many of these are also
available as controls in the chat box under **More settings**, and changing them
there updates the same setting.

For the complete list, with every setting's default, where it can be set and the
feature page that explains it, see the
[settings reference](../wiki/features/settings-reference.md). For every command, its
title and its key, see the [commands reference](../wiki/features/commands-reference.md).
This page explains the settings in plain words, group by group.

## Who can change what

The connection, sandbox, telemetry, tool-server, plugin-catalog and zero data
retention settings apply to your whole VS Code and cannot be set by a project's
settings file. That is deliberate: a repository must not be able to point the agent
at a different backend or switch off your sandbox. The same goes for every setting that
turns on spending, sending, watching or network features, such as the ones in the
sections "Tools and features that stay off" and below: they are read from **your own
user settings only**. A project's `<workspace>/.vscode/settings.json` can only make
things stricter, never looser. The rest can be set per user or per project.

## Connection

| Setting                      | Default | What it does                                                           |
| ---------------------------- | ------- | ---------------------------------------------------------------------- |
| `clawAI.backendEnvironment`  | `CLOUD` | Where the API lives: `CLOUD`, `LOCAL` or `CUSTOM`.                     |
| `clawAI.backendCustomUrl`    | empty   | The address used when the backend environment is `CUSTOM`.             |
| `clawAI.frontendEnvironment` | `CLOUD` | Where the browser sign-in page lives: `CLOUD`, `LOCAL` or `CUSTOM`.    |
| `clawAI.frontendCustomUrl`   | empty   | The address used when the frontend environment is `CUSTOM`.            |
| `clawAI.requestTimeoutMs`    | `60000` | How long a backend request may take, in milliseconds (1000 to 300000). |

`LOCAL` means `https://claw.local`, `CLOUD` means `https://claw-ai.co`. The easiest
way to change these is the connection screen. Do not put credentials or query
strings in a custom address.

## Models and runs

| Setting                        | Default   | What it does                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.routingMode`           | `AUTO`    | How a model is picked: `AUTO`, `MANUAL_MODEL`, `LOCAL_ONLY`, `PRIVACY_FIRST`, `LOW_LATENCY`, `HIGH_REASONING`, `COST_SAVER`.                                                                                                                                                                                                                                                                                          |
| `clawAI.selectedModel`         | empty     | The model you chose by hand, written as `provider:model`. Choose it from the model list in the chat, not by typing.                                                                                                                                                                                                                                                                                                   |
| `clawAI.agentMode`             | `AUTO`    | `AUTO` lets the agent act. `PLAN` makes it read-only.                                                                                                                                                                                                                                                                                                                                                                 |
| `clawAI.effortMode`            | `ULTRA`   | How much one run may spend: `LOW`, `MEDIUM`, `HIGH`, `MAX`, `XHIGH`, `ULTRA`. Ultra allows up to 100 model turns and 250 tool calls.                                                                                                                                                                                                                                                                                  |
| `clawAI.modelEffort`           | (none)    | How hard the model thinks: `MINIMAL` (Instant), `LOW`, `MEDIUM`, `HIGH`, `XHIGH`, `MAX`. Nothing is sent until you pick.                                                                                                                                                                                                                                                                                              |
| `clawAI.speedMode`             | `1X`      | `1X` (Standard), `2X` (Fast) or `THOROUGH`; also `1.5X`. With no model picked it chooses quicker or stronger models.                                                                                                                                                                                                                                                                                                  |
| `clawAI.autoCompact`           | `prompt`  | For a nearly full conversation: `off`, `prompt` (offer to summarize, as a card in the chat) or `automatic`.                                                                                                                                                                                                                                                                                                           |
| `clawAI.loadKnowledge`         | `true`    | Put a short summary of the workspace's `CLAUDE.md` or `AGENTS.md` in front of each agent run. Set `false` to turn it off.                                                                                                                                                                                                                                                                                             |
| `clawAI.agent.autoContinueMax` | `10`      | How many times the agent carries on by itself when a run ends with work still open. 0 turns it off.                                                                                                                                                                                                                                                                                                                   |
| `clawAI.outputStyle`           | `default` | How answers are written: `default`, `concise`, `explanatory`, `learning`, or one of your own.                                                                                                                                                                                                                                                                                                                         |
| `clawAI.chat.useRuntimeV2`     | `true`    | Use the newer agent engine for chat, `@clawai` and the edit commands. Turn it off to use the previous engine, a switch kept for one release. Chat can only read your workspace; a change in a connected app asks you on a card; edit commands ask as usual. A very long request, an edit command in an untrusted workspace or a server not yet updated for it still uses the previous engine. Your own settings only. |

If the model you picked is one Ollama has retired and its replacement is in your model list, the agent moves your
pick to the replacement and tells you both names. Inline completion does the same. The replacement can be priced
differently.

`clawAI.fallbackModels` (a list of `provider/model` or bare model names, empty by default) names the models to switch to, each tried once, when the chosen model is rate limited (HTTP 429) or refused because credit is spent or the provider is busy or down (`PAYG_CREDIT_EXHAUSTED`, `PAYG_FREE_ALLOWANCE_EXHAUSTED`, `PAYG_MODEL_NOT_IN_FREE_ALLOWANCE`, `PAYG_PROMPT_TOO_EXPENSIVE`). With none configured, the original error is shown.

## Approval and safety

| Setting                              | Default | What it does                                                                                                                                                                                 |
| ------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.permissionMode`              | `ASK`   | `PLAN`, `ASK`, `AUTO_EDIT`, `AUTONOMOUS_SCOPED` (shown as **Auto**), `ENTERPRISE_LOCKED` (shown as **Strict**) or `BYPASS_PERMISSIONS`. A project's settings file can only make it stricter. |
| `clawAI.autosave`                    | `off`   | `before-edit` saves unsaved changes in files an edit touches before review.                                                                                                                  |
| `clawAI.commandSandbox.mode`         | `auto`  | `auto`, `off`, `bubblewrap`, `seatbelt` or `docker`.                                                                                                                                         |
| `clawAI.commandSandbox.dockerImage`  | empty   | The container image for `docker`.                                                                                                                                                            |
| `clawAI.commandSandbox.allowNetwork` | `false` | Lets sandboxed commands use the network.                                                                                                                                                     |
| `clawAI.commandSandbox.allowedHosts` | none    | With the network on, the only sites a sandboxed command may reach, such as `registry.npmjs.org` or `*.example.com`.                                                                          |
| `clawAI.commandSandbox.deniedHosts`  | none    | Sites a sandboxed command may never reach, even if also allowed.                                                                                                                             |
| `clawAI.protectedPaths`              | none    | More files and folders the agent must always ask about before writing, in every mode. Adds to the built-in list and never shortens it.                                                       |
| `clawAI.browserOrigins`              | empty   | Extra sites the agent's browser may open without asking, such as `http://localhost:3000`.                                                                                                    |
| `clawAI.tools.httpAllowHosts`        | empty   | Servers the agent may send web requests to, such as `localhost:3000`. Empty turns the tool off.                                                                                              |
| `clawAI.tools.shellEnabled`          | `false` | Lets the agent run shell scripts, each shown to you for approval first.                                                                                                                      |
| `clawAI.tools.shellDeny`             | none    | Extra patterns that make the shell tool refuse a script.                                                                                                                                     |
| `clawAI.zeroDataRetention`           | `false` | Keep nothing: no saved run history, no uploads, no publishing, no sharing, no model comparison, no file or media creation.                                                                   |

See [Chat and the agent](chat-and-agent.md), [Running commands safely](running-commands-safely.md)
and [Privacy and security](privacy-and-security.md) for what these mean.

### Tools that stay off until you turn them on

Some tools are off until you switch them on in your own user settings. A project's `<workspace>/.vscode/settings.json` cannot turn them on.

- **Web requests** (`clawAI.tools.httpAllowHosts`). List the servers the agent may call, for example `localhost:3000` or `*.example.com`. It can then read from them while it works. Anything that changes data on a server (post, put, patch, delete) is always asked about. Private and local addresses work only when you name them.
- **Shell scripts** (`clawAI.tools.shellEnabled`). Lets the agent use pipes, `&&` and redirects. Every script is shown to you first. A built-in check also refuses scripts that reach outside the workspace, read credentials or download and run code; it is a safety net and not a sandbox, so read what you approve.

The browser needs no extra setting. Add the sites it may open to `clawAI.browserOrigins`.

## Tools and features that stay off

All of these are off until you turn them on, in your own user settings only.

| Setting                               | Default | What it does                                                                                                                    |
| ------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.tools.contractChecksEnabled`  | `false` | Lets the agent check an API against an OpenAPI or Postman file, sending only GET and HEAD to hosts in the web allow list.       |
| `clawAI.tools.createFilesEnabled`     | `true`  | Lets the agent turn text into finished PDF, Word, Excel, PowerPoint and other files. You are asked before every file.           |
| `clawAI.tools.mediaCreationEnabled`   | `true`  | Lets the agent create images, audio and short videos with your models. Each file uses your plan and asks first.                 |
| `clawAI.tools.editorEnabled`          | `false` | Lets the agent look at your open files, selection, Problems panel, terminal and a paused debugger. Read-only.                   |
| `clawAI.commentRequests.enabled`      | `false` | Start ClawAI from a comment that ends in `AI!` (change) or `AI?` (question) when you save the file.                             |
| `clawAI.followAgent.enabled`          | `false` | Open each file the agent reads or changes in a preview tab, without taking your focus.                                          |
| `clawAI.keepAwake.enabled`            | `false` | Keep the computer awake while the agent works, at most 4 hours at a time.                                                       |
| `clawAI.connections.useClawAiAccount` | `false` | Let the agent use the platforms you connected on the ClawAI website; the server runs the tool, so no token is on your computer. |

See [Files and attachments](files-and-attachments.md), [Chat and the agent](chat-and-agent.md)
and [Running commands safely](running-commands-safely.md).

## Second opinions and approvals by another model

| Setting                                      | Default  | What it does                                                                                                                                    |
| -------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.reviewedAutoMode.enabled`            | `false`  | Let a second model answer ordinary approvals such as editing a file or running tests. It starts only after you confirm the reviewer.            |
| `clawAI.reviewedAutoMode.model`              | empty    | The reviewer model. Choose it with **ClawAI: Let Another Model Approve Routine Actions**; a value typed here does nothing until you confirm it. |
| `clawAI.reviewedAutoMode.maxQuestionsPerDay` | `200`    | The most questions per day the reviewer may be asked on this computer (1 to 5000). After that, approvals come to you.                           |
| `clawAI.modelTeam.enabled`                   | `false`  | After each run that changes files, let helper models review the change. Use **ClawAI: Set Up Second-Opinion Models** to turn it on.             |
| `clawAI.modelTeam.helpers`                   | none     | The helper models, at most two. Chosen with the set-up command.                                                                                 |
| `clawAI.modelTeam.maxCalls`                  | `2`      | The most helper questions one review may ask (1 to 8).                                                                                          |
| `clawAI.modelTeam.maxTokens`                 | `120000` | The most tokens one review may use (20,000 to 1,000,000).                                                                                       |
| `clawAI.modelTeam.maxRounds`                 | `1`      | Rounds of questions per review (1 or 2).                                                                                                        |
| `clawAI.modelTeam.maxSeconds`                | `300`    | The most seconds one review may take (30 to 900).                                                                                               |

Every review uses your own plan allowance. Models are chosen from the model list in the
chat, never typed. See [Reviewed auto mode](../wiki/features/reviewed-auto-mode.md) and
[Model team](../wiki/features/model-team.md).

## Git, CI and pull requests

| Setting                                       | Default | What it does                                                                                                                                               |
| --------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.git.runRepositoryHooks`               | `false` | Let the repository's own git hooks run when the agent commits, merges or pushes in a trusted workspace. Off means they are skipped and the result says so. |
| `clawAI.ciWatch.enabled`                      | `false` | Allow watching the CI checks of a pull request or branch and starting fix runs when they fail. You start each watch yourself.                              |
| `clawAI.ciWatch.maxAttempts`                  | `3`     | The most fix runs one watch may start (1 to 10).                                                                                                           |
| `clawAI.ciWatch.timeLimitMinutes`             | `120`   | The most minutes one watch may last (5 to 720).                                                                                                            |
| `clawAI.pullRequestReview.enabled`            | `false` | Look for pull requests that wait for your review and offer a read-only review. Nothing is posted without approval.                                         |
| `clawAI.pullRequestReview.autoStart`          | `false` | Start that review by itself, up to the daily limit.                                                                                                        |
| `clawAI.pullRequestReview.intervalMinutes`    | `15`    | Minutes between two checks (5 to 240). The wait doubles after each error.                                                                                  |
| `clawAI.pullRequestReview.maxAutomaticPerDay` | `10`    | The most reviews that may start by themselves per day on this computer (1 to 200).                                                                         |
| `clawAI.worktree.copyIgnoredFiles`            | `false` | Offer to copy the git-ignored files that the repository's `.worktreeinclude` file names into a new agent worktree, after you approve the list.             |
| `clawAI.worktree.copySecretFiles`             | `false` | Let that list include secret-looking files such as `.env`. They are never pre-selected.                                                                    |
| `clawAI.worktree.setupCommand`                | none    | A command to run inside each new agent worktree, for example to install dependencies. Program first, then one entry per argument.                          |

See [Git and pull requests](git-and-pull-requests.md).

## Browser

| Setting                                | Default    | What it does                                                                                                   |
| -------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------- |
| `clawAI.browser.engine`                | `chromium` | The browser the agent tests pages with when it does not name one: `chromium`, `chrome`, `msedge` or `firefox`. |
| `clawAI.browserEvidence.retentionDays` | `7`        | How many days browser reports, screenshots, PDFs, traces and downloads stay on this computer (1 to 30).        |

Firefox needs `npx playwright-core install firefox` first. See
[browser.page tool](../wiki/features/tool-browser.md) and
[Browser evidence report](../wiki/features/browser-evidence.md).

## Context

| Setting                  | Default   | What it does                                                                       |
| ------------------------ | --------- | ---------------------------------------------------------------------------------- |
| `clawAI.maxContextBytes` | `200000`  | The most text collected as workspace context for one request (1,000 to 2,000,000). |
| `clawAI.maxContextFiles` | `40`      | The most files collected as workspace context (1 to 200).                          |
| `clawAI.exclude`         | see below | Patterns for files to leave out of context.                                        |

The default `clawAI.exclude` list is `**/.git/**`, `**/node_modules/**`, `**/dist/**`,
`**/build/**`, `**/coverage/**`, `**/.env*`, `**/*secret*` and `**/*credential*`.
Secret-looking files are always excluded, whatever you put here. ClawAI also honours the
ignore files other tools use. See [Files and attachments](files-and-attachments.md).

## Rules, notes and checks after edits

| Setting                           | Default | What it does                                                                                                                       |
| --------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.scopedRules`              | `all`   | Which rule files load when a file they are for comes into play: `all`, `clawai` (only `.clawai/rules`) or `off`.                   |
| `clawAI.projectMemorySuggestions` | `true`  | Let the agent suggest one short project note after a run. Saved only when you accept its text, and never with zero data retention. |
| `clawAI.afterEdit.checkProblems`  | `true`  | After the agent edits a file, tell it about the errors its edit added (up to 3 repair rounds per file).                            |
| `clawAI.afterEdit.format`         | `false` | Format each file the agent changed with your own formatter, in the same undo step.                                                 |
| `clawAI.reviewAllChanges.notice`  | `true`  | Show a notice with a **Review changes** button when a run has changed files.                                                       |

## Suggestions and completion

| Setting                                     | Default | What it does                                                                                                               |
| ------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.suggestNextPrompt`                  | `false` | After an answer, offer one suggested next message. It is only put in the box when you press `Tab`.                         |
| `clawAI.suggestNextPromptMaxPerDay`         | `50`    | The most next-message suggestions per day on this computer (1 to 1000).                                                    |
| `clawAI.inlineCompletion.enabled`           | `false` | Experimental: suggests code at the cursor; press `Tab` to accept. The code around the cursor goes to the model you choose. |
| `clawAI.inlineCompletion.maxRequestsPerDay` | `50`    | The most Tab suggestions per day on this computer (1 to 1000).                                                             |

Each suggestion uses your plan allowance. See
[Chat and the agent](chat-and-agent.md).

## Display

| Setting                                      | Default | What it does                                                                                                                   |
| -------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `clawAI.viewDensity`                         | `full`  | `full` shows everything. `focus` shows only the chat and message box.                                                          |
| `clawAI.historyLimit`                        | `50`    | How many recent conversations are listed (5 to 500).                                                                           |
| `clawAI.codeLensEnabled`                     | `false` | Show **Explain**, **Generate tests** and **Document** above the first line of every file.                                      |
| `clawAI.notifications.suppressLimitRefusals` | `false` | Show a limit notice (rate limit, quota, spent credit) in the status bar instead of a popup. It is never dropped, only quieter. |

## Extending and observing

| Setting                            | Default | What it does                                                                                                                                       |
| ---------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clawAI.hooks`                     | none    | Commands to run at points in a run. Read from your user settings only. See [Extend it](extend-it.md).                                              |
| `clawAI.mcpServers`                | none    | Your own tool servers, by name. See [Extend it](extend-it.md).                                                                                     |
| `clawAI.pluginMarketplaces`        | none    | Plugin catalogs to browse. See [Extend it](extend-it.md).                                                                                          |
| `clawAI.pluginSignaturePolicy`     | `warn`  | What to do with a catalog plugin that is not signed by a trusted publisher: `off`, `warn` or `require`.                                            |
| `clawAI.trustedPluginPublishers`   | none    | Publishers whose plugin signatures you trust, each with a public key.                                                                              |
| `clawAI.allowPrivatePluginSources` | `false` | Allow plugin catalogs and downloads from private, local and intranet addresses. Turn on only for an intranet catalog you trust.                    |
| `clawAI.telemetryEndpoint`         | empty   | An OpenTelemetry (OTLP) address that should receive run traces. Empty sends nothing. Must be HTTPS unless it is on your computer.                  |
| `clawAI.diagnosticReports`         | `false` | Send reports about failed runs (codes, tool names, our function names and counts, never your code or prompts) after you agree on a consent screen. |

Headers for that endpoint, such as an API key, are not a setting. Run **ClawAI: Set
Telemetry Headers** and they are stored in your operating system's credential store.

## Good to know

- Secrets are deliberately not settings. The old `clawAI.backendUrl` and
  `clawAI.telemetryHeaders` settings still exist for older setups; use the connection
  screen and **ClawAI: Set Telemetry Headers** instead.
- A setting you change in the chat box may apply to just the open folder.
- If a setting seems to have no effect, check whether your organization's rules cap
  it, especially the approval level, or whether a project settings file is trying to
  loosen it (only your user settings can).

## Tool limits

Your own settings only. Defaults are the old fixed numbers; see [tool limits](../wiki/features/tool-limits.md).

| Setting                               | Default | What it does                                            |
| ------------------------------------- | ------- | ------------------------------------------------------- |
| `clawAI.limits.searchTimeoutSeconds`  | `20`    | How long one search or file listing may run (5 to 120). |
| `clawAI.limits.searchMaxFiles`        | `5000`  | Files one search may open (100 to 50000).               |
| `clawAI.limits.searchMaxMegabytes`    | `32`    | Text one search may read (1 to 256).                    |
| `clawAI.limits.readMaxMegabytes`      | `5`     | Biggest file the read tool opens (1 to 50).             |
| `clawAI.limits.commandTimeoutSeconds` | `120`   | Command time when none is given (10 to 1800).           |

The other limits (`searchMaxMatches`, `searchMaxFileKilobytes`, `listMaxEntries`, `globMaxResults`, `commandMaxTimeoutSeconds`, `commandOutputChars`) are listed on the feature page.

## Review when

- A setting is added, removed, renamed, or changes its default or range in `package.json`.
- A setting moves between "your settings only" and "project can set".
- The settings reference page is regenerated and disagrees with this page.

Last verified: 2026-12-24 against version 1.148.0.
