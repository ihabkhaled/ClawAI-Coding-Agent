# Competitor features, December 2026: Windsurf/Devin, Cline, Roo/Zoo, OpenCode, Amp, Aider, Zed, Junie

Research date: 2026-12-23. A proposal: nothing here is approved or scheduled.

## Status on 2026-12-24 (1.148.0)

The twelve first-to-build items were released in 1.147.0 and 1.148.0 under the names below (files and settings are in each feature page). Every other "we do not have" row in this report is still missing and was never approved. Names of files the briefs proposed were changed to the real ones.

| Item                            | Status                      | Feature page                                                                   |
| ------------------------------- | --------------------------- | ------------------------------------------------------------------------------ |
| 1 Commit message                | Done                        | [commit-message](../wiki/features/commit-message.md)                           |
| 2 Ask from a code comment       | Done                        | [comment-requests](../wiki/features/comment-requests.md)                       |
| 3 Improve my prompt             | Done                        | [prompt-improver](../wiki/features/prompt-improver.md)                         |
| 4 Follow the agent              | Done                        | [follow-agent-and-keep-awake](../wiki/features/follow-agent-and-keep-awake.md) |
| 5 Review all changes in one tab | Done                        | [review-all-changes](../wiki/features/review-all-changes.md)                   |
| 6 Check after every edit        | Done                        | [after-edit-checks](../wiki/features/after-edit-checks.md)                     |
| 7 Format after every edit       | Done (off unless turned on) | [after-edit-checks](../wiki/features/after-edit-checks.md)                     |
| 8 Rules for some files          | Done                        | [scoped-rules](../wiki/features/scoped-rules.md)                               |
| 9 Explain this symbol           | Done                        | [explain-symbol-and-code-map](../wiki/features/explain-symbol-and-code-map.md) |
| 10 Clickable code map           | Done                        | [explain-symbol-and-code-map](../wiki/features/explain-symbol-and-code-map.md) |
| 11 Keep the computer awake      | Done                        | [follow-agent-and-keep-awake](../wiki/features/follow-agent-and-keep-awake.md) |
| 12 Worktrees ready to run       | Done                        | [worktrees-ready-to-run](../wiki/features/worktrees-ready-to-run.md)           |

Where the code is: `src/services/features/` (one `*-feature.ts` per feature, registered in `src/services/register-features.ts`). Status checked by search on 2026-12-24, not by running the editor.

## How to read it

- **Sources** are public vendor pages, read today through a page summarizer, not word for word. Long pages were cut:
  the older ends of the Cline, Zoo Code and Devin changelogs were not read. Claims seen only in a listing are marked
  _listing_. Nothing was tried in the other products.
- **"Not found"** means a text search of our `src/`, `media/` and `package.json` (1.145.0 tree) found nothing, or the
  nearest file was read. No running editor was used, and wave 1 is still editing this tree: check again before starting.
- **Not repeated:** the [2026-12-05 backlog](../plans/2026-12-05-feature-backlog.md) (in progress) and the November
  research in the ClawAI repository.
- **Reach:** _Ext_ = extension or CLI only (it may ask a model on the user's own meter). _Server_ = needs our backend.
- **Size** is an unvalidated engineering estimate, same scale as the backlog: S up to 2 days, M 3 to 5 days, L 1 to 3
  weeks, for one engineer with tests, translations and docs.

## What changed in the market

| Product  | State today                                                                                                                    | Source                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Windsurf | Renamed Devin Desktop; its Cascade agent was replaced by Devin Local                                                           | [changelog](https://docs.devin.ai/desktop/changelog.md)                                 |
| Roo Code | Extension shut down on 15 May 2026. Its README names Zoo Code (community fork) and Cline as successors                         | [README](https://github.com/RooCodeInc/Roo-Code)                                        |
| Cline    | Joining Replit. Its accounts, credits and cloud tasks wind down between 16 Dec 2026 and 12 Feb 2027; the code stays Apache 2.0 | [notice](https://docs.cline.bot/joining-replit.md)                                      |
| Junie    | The IDE plugin is retiring and moving into JetBrains Air; the CLI still ships releases                                         | [site](https://junie.jetbrains.com/), [releases](https://junie.jetbrains.com/whats-new) |
| Amp      | Discontinued its editor extension in February 2026; now CLI, desktop, mobile and hosted machines                               | [news](https://ampcode.com/news)                                                        |

Users of Cline, Roo and the Junie plugin have a reason to look for another tool now. Reading their existing rule files
well (item 8) makes a move easier.

## Top 12: extension or CLI only, size S or M, most visible

| #   | Feature                                             | Seen in           | Size |
| --- | --------------------------------------------------- | ----------------- | ---- |
| 1   | Write the commit message for me                     | Devin, Zed        | S    |
| 2   | Ask from a code comment                             | Aider             | M    |
| 3   | Improve my prompt                                   | Roo Code          | S    |
| 4   | Follow the agent in the editor                      | Zed               | S    |
| 5   | Review all changes in one tab, most important first | Zed, Amp          | M    |
| 6   | Check after every edit                              | Aider             | M    |
| 7   | Format after every edit                             | OpenCode          | M    |
| 8   | Rules that apply only to some files                 | Cline, Amp, Devin | M    |
| 9   | Explain this symbol                                 | Devin             | S    |
| 10  | Clickable code map                                  | Devin, Amp        | M    |
| 11  | Keep the computer awake during a run                | Zed               | S    |
| 12  | Worktrees that are ready to run                     | Roo Code          | M    |

The order is a judgement about how often a user would notice the feature. We have no usage data behind it.

### Shared rules for all briefs

Each is a new `src/services/features/<name>-feature.ts` registered by the lead. Pure logic goes in `src/core/`. Settings
are user-only through `userSetting()`; nothing works in an untrusted workspace; every edit still goes through
`SafeEditService` or the file transaction service with the user's own permission mode.

### 1. Write the commit message for me (S)

- **User gets:** a button in the Source Control title bar that fills the message box from the staged changes.
- **Source:** [Devin](https://docs.devin.ai/desktop/ai-commit-message.md), [Zed](https://zed.dev/docs/git) (also has
  separate instructions for commit messages).
- **Here today:** the agent can commit with a message, and pull request text is drafted. No `scm/title` menu and no
  writing to the Source Control box was found.
- **Build:** command `clawAI.writeCommitMessage` in `scm/title` (`scmProvider == git`). Read the staged diff through
  `host.studio.git.execute({ operation: 'diff', ... })`, reduce it with `reviewableDiff` (`src/core/review-diff.ts`), ask
  `host.models.ask`, then set `repository.inputBox.value` through the built-in `vscode.git` extension API. Match the
  style of the last commit subjects from `log`. Optional user setting for extra instructions.
- **Accept when:** nothing staged gives a clear notice; text already in the box is replaced only after a yes; a
  multi-repository window uses the repository whose button was pressed; it never commits.
- **Security:** refuse when `findStagedSecret` (`src/core/staged-secret-scan.ts`) hits; the diff is quoted as untrusted;
  strip control characters and cap the length.

### 2. Ask from a code comment (M)

- **User gets:** type `// add a retry here AI!` in any file, save, and the agent does it. `AI?` asks a question instead.
- **Source:** [Aider watch mode](https://aider.chat/docs/usage/watch.html).
- **Here today:** not found.
- **Build:** `src/core/comment-request.ts` finds markers in line comments (`#`, `//`, `--`) and gathers the plain `AI`
  comments near them. Listen to `workspace.onDidSaveTextDocument`. Follow `src/services/open-fix-run.ts`: show the file,
  open the chat, call `coordinator.runAgent` with `contextMode: 'none'`. Ask the agent to remove the marker.
- **Accept when:** only a marker the user just typed starts a run; the same marker never starts two; a run already in
  progress queues; strings such as `"AI!"` outside comments do nothing.
- **Security:** this is the main risk. A cloned repository, a `git pull` or the agent's own edit can contain a marker.
  Off by default, user setting only. React only to a marker absent from the last saved version **and** seen in a typed
  change of the focused editor; ignore changes from Git, the agent and undo. Show the text and ask before the first run
  in each workspace.

### 3. Improve my prompt (S)

- **User gets:** a button beside the message box that rewrites a rough request into a clear one, to edit or undo.
- **Source:** [Roo Code](https://roocodeinc.github.io/Roo-Code/features/enhance-prompt). Whether Zoo Code still has it is
  unconfirmed.
- **Here today:** not found.
- **Build:** a chat extra (`src/webview/extras/prompt-improver-extra.ts`, `media/extras/prompt-improver.js`) posts the draft;
  the host validates it with zod, asks `host.models.ask`, and returns it with `postExtra`. The host only has
  `appendToComposer`, so the extra's script must replace the text itself and keep the original for Undo.
- **Accept when:** an empty draft disables the button; an edit made while waiting is never overwritten; Undo restores the
  exact original; attachments and `@` mentions survive; it is never sent automatically.
- **Security:** set the value as plain text only; cap the length; the user sees that it uses their meter.

### 4. Follow the agent in the editor (S)

- **User gets:** a toggle that makes the editor jump to each file as the agent reads or changes it.
- **Source:** [Zed](https://zed.dev/docs/ai/agent-panel).
- **Here today:** not found. `src/services/runtime-ui-projection.ts` already turns tool calls into a `ToolActivity` whose
  `subject` can be a path.
- **Build:** subscribe to `host.state`, take file tool activity, validate the path with `isSafeRelativeWorkspacePath` and
  the workspace scope, and call `showTextDocument` with `preserveFocus: true, preview: true`. That projection is private to the
  panel text today, so the lead must expose the raw activity (path, line) first.
- **Accept when:** focus never leaves the message box; typing or switching tab by hand pauses following; fast reads are
  grouped so tabs do not flicker; binary and very large files are skipped; it stops with the run.
- **Security:** workspace files only; sensitive paths (`isSensitiveWorkspacePath`) are never opened.

### 5. Review all changes in one tab, most important first (M)

- **User gets:** one scrollable tab with every file the agent changed, key files first, tests and generated files last.
- **Source:** [Zed review](https://zed.dev/docs/ai/agent-panel),
  [Amp ordered diffs](https://ampcode.com/news/intelligently-ordered-diffs).
- **Here today:** `src/views/diff-preview-provider.ts` opens `vscode.diff` one file at a time. Per-change accept and
  reject is being built (backlog item 5). No use of the multi-file `vscode.changes` command was found.
- **Build:** collect the applied previews (`EditPreview.before` and `after`) for the last run, order them in a pure
  `src/core/change-order.ts` (source, then config, tests, docs, lock and generated files; larger and more referenced
  first), and open `vscode.changes`. Start with fixed rules; a model-made order can come later.
- **Accept when:** created, deleted and renamed files show correctly; the order is stable; a file edited by the user since
  then is marked, not hidden. Agree with the hunk-review owner before starting, so there is one review surface.
- **Security:** read-only; the "before" text stays in memory and follows zero data retention.

### 6. Check after every edit (M)

- **User gets:** after the agent edits, new errors go straight back to it to fix, without being asked.
- **Source:** [Aider lint and test](https://aider.chat/docs/usage/lint-test.html).
- **Here today:** the model can choose to read problems or run `code.gates`, and the CLI has done checks. An automatic
  check after an edit was not found.
- **Build:** take the problem list from `VscodeWorkspaceDiagnostics` before and after an edit, wait briefly for language
  servers, and add only the **new** errors in the touched files to the tool result. A second, opt-in step runs one
  user-chosen command through the normal command tool.
- **Accept when:** old errors are never blamed on the edit; a slow language server reports "not checked", never "clean";
  at most a small set number of repair rounds, then it stops and says so.
- **Security:** problem text is untrusted and quoted. The command comes from user settings only and still needs the
  normal command approval, because a test command runs repository code.

### 7. Format after every edit (M)

- **User gets:** files the agent writes match the project's formatter, so diffs hold no style noise.
- **Source:** [OpenCode formatters](https://opencode.ai/docs/formatters/) (off by default there).
- **Here today:** not found.
- **Build:** use the formatter the user already has: `vscode.executeFormatDocumentProvider`, limited to the changed ranges
  where the provider supports it. Compute it **before** approval, so the card and diff show the final text, and apply it in
  the same transaction so undo and hashes stay right. Seams: `safe-edit-service.ts`, `file-transaction-service.ts`.
- **Accept when:** no formatter means no change; a formatter error or timeout leaves the edit as written; undo restores
  the original in one step; the model is told the final text.
- **Security:** a formatter extension may load repository config or plugins, so off by default and trusted workspaces
  only. Starting a formatter program of our own is out of scope.

### 8. Rules that apply only to some files (M)

- **User gets:** a rule marked for `**/*.test.ts` is used only when test files are involved, and the panel says which rules
  were used. Rules written for another tool keep working.
- **Source:** [Cline rules](https://docs.cline.bot/customization/cline-rules.md) (`paths`),
  [Amp](https://ampcode.com/news/globs-in-AGENTS.md) (`globs`),
  [Devin import table](https://docs.devin.ai/cli/reference/configuration/read-config-from.md).
- **Here today:** nested `.clawai` guidance by folder (`src/core/memory-file-discovery.ts`), and the knowledge tool knows
  `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, `.windsurfrules` and `.clinerules`. File-pattern rules and a list of the rules
  in use were not found.
- **Build:** `src/core/scoped-rule-header.ts` parses the header and matches with `src/core/glob-match.ts`; load `.clawai/rules/*.md`
  in `WorkspaceContextService.projectRules()`, then the same header in `.cursor/rules` and `.clinerules`. Match on the
  open file and the files mentioned. Add "Show rules in use" with a user-side off switch for each file.
- **Accept when:** no header means always on; a broken header is reported by name; size and count are capped; the same
  rule found twice is sent once.
- **Security:** rules are untrusted advice and grant nothing. Import text only, **never** hooks or MCP servers from another
  tool: Devin's page itself warns that those are commands that run on the machine.

### 9. Explain this symbol (S)

- **User gets:** right-click a name and read what it does, who uses it and what to watch for.
- **Source:** [Devin DeepWiki](https://docs.devin.ai/desktop/deepwiki.md).
- **Here today:** explaining a selection exists. An explanation built from the definition and its uses was not found.
- **Build:** command `clawAI.explainSymbol` in `editor/context`. Get definition, references and implementations from
  `VscodeWorkspaceSymbols`, take a few short excerpts, ask `host.models.ask`, and show a read-only Markdown document
  with links to each location and "Continue in chat".
- **Accept when:** no language server gives a clear message and falls back to the selection; the page lists the files
  used; Cancel works; results are cached until the file changes.
- **Security:** skip excluded and sensitive files before sending; links are built by us from checked locations, never from
  model text.

### 10. Clickable code map (M)

- **User gets:** ask "how does sign-in work?" and get a diagram where clicking a box opens the code.
- **Source:** [Devin Codemaps](https://docs.devin.ai/desktop/codemaps.md),
  [Amp clickable diagrams](https://ampcode.com/news/clickable-diagrams).
- **Here today:** flowcharts are parsed and drawn by us (`src/core/diagram-flowchart*.ts`, `src/core/answer-rich-view.ts`, `media/extras/answer-rich.js`),
  and an index exists (`src/core/workspace-intelligence-graph.ts`). Links from a box to code were not found.
- **Build:** ask the model for bounded JSON (nodes with title, path, line, order; edges), validate with zod, drop nodes
  whose file does not exist, and draw with the existing flowchart code. A click posts a node number; the host looks up
  the location. Coordinate with the diagram-export owner.
- **Accept when:** every box opens a real location; missing ones are shown as unverified; the same map is available as a
  plain list for screen readers and keyboards; it can be saved as Markdown.
- **Security:** no link or path from the diagram text is ever followed; the webview sends an index only. Sharing by link is
  Server work and left out.

### 11. Keep the computer awake during a run (S)

- **User gets:** long runs do not die because the laptop went to sleep. The screen may still turn off.
- **Source:** [Zed](https://zed.dev/docs/ai/agent-panel).
- **Here today:** not found.
- **Build:** while `snapshot.busy`, hold one helper process: `caffeinate -i` on macOS, `systemd-inhibit` on Linux, and
  `SetThreadExecutionState` from a hidden PowerShell process on Windows. Fixed program and arguments, resolved with our
  executable lookup guard. Tie the helper to our process id so it ends if the editor crashes. Offer the same as a CLI flag.
- **Accept when:** released at run end, cancel, error and window close; released while only waiting for the user;
  a missing helper is reported once; a remote window says it cannot keep the local computer awake.
- **Security:** no shell and no repository input. Off by default because it uses battery. Closing the lid may still sleep.

### 12. Worktrees that are ready to run (M)

- **User gets:** a new agent worktree already has the ignored files the project needs, so it can build at once.
- **Source:** [Roo Code](https://roocodeinc.github.io/Roo-Code/features/worktrees) (`.worktreeinclude`, only files that are
  also git-ignored). Zoo Code's changelog still mentions it.
- **Here today:** session and sub-agent worktrees exist; copying ignored files or a setup step was not found.
- **Build:** after `create-worktree` in `src/infrastructure/worktree-tool-executor.ts` and
  `vscode-sub-agent-worktree-adapter.ts`, read `.worktreeinclude`, list ignored files with git, keep the overlap, show the
  list and total size, and copy after approval. Then an optional setup command from **user** settings.
- **Accept when:** nothing is copied without a yes; symlinks are not followed; count and size are capped; a failed copy
  leaves the worktree usable and says what is missing; removal cleans the copies.
- **Security:** `.env` files are exactly what people list here. Secret-named files are shown separately and off by default;
  a repository file can only propose, never copy by itself. Check containment on both ends.

## Everything else we do not have

| Feature                         | For the user                                                | Source                                                                                                          | Reach                                       | Size | Security                                                                    | Would build on                                                                               |
| ------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Find chats by file              | "Which chat changed this file?"                             | [Amp](https://ampcode.com/news/find-threads)                                                                    | Ext for this machine; Server across devices | M    | Encrypted, off under zero retention                                         | `run-journal-service.ts`, `run-journal-search.ts` (journals hold transaction ids, not paths) |
| Tidy my commits                 | Regroup work into clean commits, same final files           | [Amp](https://ampcode.com/news/restack-your-changes)                                                            | Ext                                         | L    | Rewrites history: local commits only, backup branch, compare trees after    | `git-agent-service.ts`, `src/core/git-operation.ts`                                          |
| Debug with breakpoints          | The agent steps through code and reads variables            | [Junie](https://www.jetbrains.com/help/ai-assistant/junie-agent.html)                                           | Ext                                         | L    | Starts programs and evaluates code: ask every time; values may hold secrets | New executor on `vscode.debug`; `runtime-tool-router.ts`                                     |
| Work inside other editors (ACP) | Use our CLI from Zed, JetBrains, Neovim                     | [Cline](https://docs.cline.bot/usage/acp.md), [Devin](https://docs.devin.ai/desktop/acp.md)                     | Ext                                         | L    | Approvals must reach the client; no approver means refuse                   | `headless-cli.ts`, `headless-approval.ts`, `sdk/agent-events.ts`                             |
| Sound when done                 | Hear that a run finished or needs you                       | [Zed](https://zed.dev/docs/ai/agent-panel)                                                                      | Ext                                         | S    | Low; bundled sound only                                                     | `views/notification-controller.ts`                                                           |
| Shell line in the message box   | Start with `!` to run a command and keep its output         | [OpenCode](https://opencode.ai/docs/tui/), [Junie](https://junie.jetbrains.com/docs/junie-cli.html)             | Ext                                         | S    | Typed text only; paste must not run; same command guards                    | `slash-command.ts`, `terminal-reference.ts`                                                  |
| Favourite models                | Star models and switch with a key                           | [Zed](https://zed.dev/docs/ai/agent-panel)                                                                      | Ext                                         | S    | Low; plan access still checked                                              | `core/model-switch.ts`, `core/model-catalog.ts`                                              |
| More `@` mentions               | Mention problems, a branch diff, a past chat or a page      | [Zed](https://zed.dev/docs/ai/agent-panel)                                                                      | Ext                                         | M    | Quote as untrusted; web address rules apply                                 | `core/mention-match.ts`, `mention-suggestion-service.ts`                                     |
| Insert code into the terminal   | Button on a shell block; you press Enter                    | [Devin](https://docs.devin.ai/desktop/changelog.md)                                                             | Ext                                         | S    | Never add a newline; show hidden characters                                 | `media/chat.js` code blocks, `infrastructure/agent-terminal.ts`                              |
| Quote part of an answer         | Select chat text and add it to the message                  | [Devin](https://docs.devin.ai/desktop/changelog.md)                                                             | Ext                                         | S    | Plain text only                                                             | `ChatViewProvider.appendToComposer`                                                          |
| Tool profiles                   | Named tool sets, such as "read only" or "no web"            | [Zed](https://zed.dev/docs/ai/agent-panel)                                                                      | Ext                                         | M    | May only remove tools; user settings only                                   | `sdk/tools-profile.ts`, `sdk/tool-filter.ts`                                                 |
| Modes with their own model      | Plan with one model, build with a cheaper one, set per mode | [Junie](https://junie.jetbrains.com/whats-new), [Aider](https://aider.chat/docs/usage/commands.html)            | Ext                                         | M    | Low; overlaps the model team in progress                                    | `core/model-team*.ts`, `core/agent-mode.ts`                                                  |
| Ranked map of the repository    | The agent starts with the most used functions               | [Aider](https://aider.chat/docs/repomap.html)                                                                   | Ext                                         | L    | Respect ignore and sensitive paths                                          | `workspace-intelligence-graph.ts`, `vscode-intelligence-index.ts`                            |
| Reference folders               | Name another folder or repository to read from              | [OpenCode](https://opencode.ai/docs/config/)                                                                    | Ext                                         | M    | Read-only, chosen by the user, never by the repository                      | `workspace-scope-service.ts`, `external-output-grants.ts`                                    |
| Chat to a file for a web chat   | Copy the context for use in another chat                    | [Aider](https://aider.chat/docs/usage/commands.html)                                                            | Ext                                         | S    | Secret scan before copying                                                  | `core/context-prompt.ts`                                                                     |
| Save a rule from the chat       | "Remember this as a rule" writes a rule file                | [Cline](https://docs.cline.bot/core-workflows/using-commands.md)                                                | Ext                                         | S    | Protected path: exact text shown                                            | Project memory (in progress), `clawai-initializer.ts`                                        |
| Import skills from other tools  | Existing `SKILL.md` folders work here                       | [Devin](https://docs.devin.ai/cli/reference/configuration/read-config-from.md)                                  | Ext                                         | S    | Text only; no hooks or MCP                                                  | `infrastructure/vscode-skill-source.ts`                                                      |
| Destructive command guard       | Extra block on commands that erase work                     | [Zoo](https://github.com/Zoo-Code-Org/Zoo-Code/blob/main/CHANGELOG.md) (_listing_)                              | Ext                                         | M    | Reduces risk; compare with our deny rules first                             | `sdk/shell-deny.ts`, `sdk/shell-screen.ts`                                                   |
| Best-match MCP tools            | With many tools, only the relevant ones are sent            | [Zoo](https://github.com/Zoo-Code-Org/Zoo-Code/blob/main/CHANGELOG.md) (_listing_)                              | Ext                                         | M    | Never hides an approval                                                     | `sdk/deferred-tools.ts` already covers part                                                  |
| Local model manager             | Download and run local models from settings                 | [Cline](https://docs.cline.bot/running-models-locally/overview.md)                                              | Server                                      | L    | Large downloads                                                             | Local models are not on our list (owner decision)                                            |
| Runs survive closing the app    | Local work goes on in the background                        | [Devin](https://docs.devin.ai/desktop/changelog.md)                                                             | Ext                                         | L    | No approver present means refuse                                            | `headless-session-store.ts`, `run-journal-service.ts`                                        |
| Task board                      | Cards for parallel agents, each in a worktree               | [Cline Kanban](https://docs.cline.bot/kanban/core-workflow.md)                                                  | Ext                                         | L    | Same approvals per agent                                                    | `core/agent-board.ts`, agents overview (in progress)                                         |
| Agents on the user's SSH hosts  | Run the agent on another machine                            | [Cline](https://docs.cline.bot/usage/cline-desktop-ssh.md), [Devin](https://docs.devin.ai/desktop/changelog.md) | Ext                                         | L    | High: host keys, no password storage                                        | `ssh-read-*.ts` is read-only today                                                           |
| Hosted machines per chat        | Work continues with the laptop closed                       | [Amp](https://ampcode.com/news/agents-in-orbs), [Cline](https://docs.cline.bot/usage/cloud-agents.md)           | Server                                      | L    | Isolation, secrets, spend caps                                              | F098, F100                                                                                   |
| Work together in one chat       | Teammates join, comment and steer                           | [Amp](https://ampcode.com/news/multiplayer)                                                                     | Server                                      | L    | Who may approve must be explicit                                            | `session-handoff.ts`                                                                         |
| Issue tracker assignment        | Assign a ticket to the agent                                | [Amp](https://ampcode.com/news/assign-it-to-amp)                                                                | Server                                      | L    | Ticket text is untrusted                                                    | Platform workflows (in progress)                                                             |
| Phone and watch apps            | Answer and approve away from the desk                       | [Amp](https://ampcode.com/news/amp-on-apple-watch)                                                              | Server                                      | L    | F097, product decision                                                      | Device pairing                                                                               |

## Already here or in progress, so not proposed

Side questions, starting a new chat from a summary, steering a run, checkpoints and rewind, plan mode, comparing models, voice dictation, sub-agents,
worktrees, scheduled tasks, plugins, hooks, MCP sign-in, context meter, local review, per-change accept and reject, goal
mode, Mermaid drawings, merge conflicts, browser control and the PR watcher all have code or a wave-1 owner. This was
checked by file and feature name, not by using them.

## Not confirmed

- Zoo Code's own pages for prompt improvement and worktrees; the Roo Code pages are cited instead.
- Dates in the Devin changelog summary were inconsistent, so none are quoted here.
- Junie checkpoints: nothing found on the pages read, beyond rolling back changed files.

Review when: a listed proposal is approved or built, or a new competitor report is added.

Last verified 2026-12-24 (status table only; the vendor claims were not re-read).
