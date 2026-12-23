# Competitor features, December 2026: Antigravity, Gemini CLI, Copilot, Kiro

Research date: 2026-12-23. A proposal: nothing here is approved or scheduled.

## Status on 2026-12-24 (1.148.0)

The twelve first-to-build items were released in 1.147.0 and 1.148.0 under the names below (files and settings are in each feature page). Every other "we do not have" row in this report is still missing and was never approved. Names of files the briefs proposed were changed to the real ones.

| Item                                        | Status | Feature page                                                                       |
| ------------------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| 1 Commands when you type `/`                | Done   | [slash-commands](../wiki/features/slash-commands.md)                               |
| 2 Quote part of an answer                   | Done   | [chat-navigation](../wiki/features/chat-navigation.md)                             |
| 3 Side question that knows the conversation | Done   | [next-prompt-and-side-question](../wiki/features/next-prompt-and-side-question.md) |
| 4 Find in conversation                      | Done   | [chat-navigation](../wiki/features/chat-navigation.md)                             |
| 5 Specs                                     | Done   | [specs](../wiki/features/specs.md)                                                 |
| 6 Interview me first                        | Done   | [slash-commands](../wiki/features/slash-commands.md)                               |
| 7 Private files                             | Done   | [private-files](../wiki/features/private-files.md)                                 |
| 8 Paused debugger                           | Done   | [editor-readers](../wiki/features/editor-readers.md)                               |
| 9 Start from a GitHub issue                 | Done   | [specs](../wiki/features/specs.md)                                                 |
| 10 Interactive command line                 | Done   | [cli-scripts-and-chat](../wiki/features/cli-scripts-and-chat.md)                   |
| 11 What did I do today                      | Done   | [daily-report](../wiki/features/daily-report.md)                                   |
| 12 Pipe text into the command line          | Done   | [cli-scripts-and-chat](../wiki/features/cli-scripts-and-chat.md)                   |

Where the code is: `src/services/features/` (one `*-feature.ts` per feature, registered in `src/services/register-features.ts`). Status checked by search on 2026-12-24, not by running the editor.

## How to read it

- **Sources** are official public pages, read today through a page summarizer, not word for word. Nothing was tried in
  the other products. _(listing)_ means only a changelog line or title was read, so details are unconfirmed.
- **"Not found"** means a text search of our `src/`, `media/` and `package.json` (1.145.0 tree) found nothing, or the
  nearest file was read. No editor was run, and wave 1 is still changing this tree: check again before starting.
- **Not repeated:** the [2026-12-05 backlog](../plans/2026-12-05-feature-backlog.md) (in progress), the November
  research in the ClawAI repository, and the briefs in the
  [Windsurf, Cline and others report](competitors-2026-12-windsurf-cline-others.md). Overlaps are listed near the end.
- **Reach:** _Ext_ = extension or CLI only (it may ask a model on the user's own meter). _Server_ = needs our backend.
- **Size** is an unvalidated estimate for one engineer with tests, translations and docs: S up to 2 days, M 3 to 5 days,
  L 1 to 3 weeks.

## State of the products

| Product            | State today                                                                                                      | Source                                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Antigravity        | App 2.43.0 (22 Dec), a CLI, an SDK, and extensions for VS Code, Visual Studio, JetBrains, Zed, Xcode and Eclipse | [changelog](https://antigravity.google/changelog)                                                                               |
| Gemini CLI         | 0.74.0 (15 Dec). Recent releases are mostly security and stability                                               | [changelog](https://geminicli.com/docs/changelogs/)                                                                             |
| Gemini Code Assist | Sales of Standard and Enterprise ended 9 Oct 2026. The 2026 notes are almost all bug fixes                       | [notes](https://docs.cloud.google.com/gemini/docs/codeassist/release-notes)                                                     |
| GitHub Copilot     | CLI 1.0.129 (18 Dec), VS Code 1.151 (15 Dec), a desktop app, cloud sessions                                      | [CLI](https://raw.githubusercontent.com/github/copilot-cli/main/changelog.md), [VS Code](https://code.visualstudio.com/updates) |
| Kiro               | IDE 1.7.76 and CLI 3.13.0, plus VS Code extension, web, mobile and bots                                          | [changelog](https://kiro.dev/changelog/)                                                                                        |

Kiro retired its Tab autocomplete on 17 and 18 December. We are building ours now (backlog item 19). The reason was not
read, so this is a prompt to check the cost and value, not a reason to stop.

## Top 12: extension or CLI only, size S or M, most visible

| #   | Feature                                   | Seen in                     | Size |
| --- | ----------------------------------------- | --------------------------- | ---- |
| 1   | Commands when you type `/`                | All four                    | S    |
| 2   | Quote part of an answer                   | Antigravity, Kiro           | S    |
| 3   | Side question that knows the conversation | Antigravity, Copilot, Kiro  | M    |
| 4   | Find in conversation                      | Antigravity, Copilot        | S    |
| 5   | Specs: requirements, design, tasks        | Kiro                        | M    |
| 6   | Interview me first                        | Antigravity                 | S    |
| 7   | Private files stay private in every tool  | Kiro                        | M    |
| 8   | Give the agent the paused debugger        | VS Code with Copilot        | M    |
| 9   | Start from a GitHub issue                 | Copilot                     | M    |
| 10  | Interactive command line                  | All four                    | M    |
| 11  | What did I do today                       | Copilot                     | S    |
| 12  | Pipe text into the command line           | Not confirmed in these four | S    |

The order is a judgement about how often a user would notice each one. We have no usage data behind it. Item 7 is less
visible, but users who write an ignore file probably expect it to work everywhere.

### Shared rules for all briefs

Panel features are a new `src/services/features/<name>-feature.ts` registered by the lead. Pure logic goes in
`src/core/`. Settings are read with `userSetting()`. Nothing collects or runs in an untrusted workspace. Edits keep
going through `SafeEditService` or the file transaction service. Text from outside is quoted as untrusted data.

### 1. Commands when you type `/` (S)

- **User gets:** `/` in the message box lists what the panel can do: compact, new, plan, review, rewind, export, usage.
- **Source:** [Antigravity](https://antigravity.google/docs/cheatsheet/),
  [Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference),
  [Gemini](https://geminicli.com/docs/reference/commands/), [Kiro](https://kiro.dev/docs/reference/slash-commands/).
- **Here today:** `MentionSuggestionService.commandSuggestions` offers skills only, and the one built-in skill is
  `security-review`. The other actions exist, but only in the Command Palette or buttons.
- **Build:** a fixed table in `src/core/panel-commands.constants.ts` (name, existing command id, argument rule). Add its rows to
  `src/services/mention-suggestion-service.ts`. When a message is sent, match it before `expandSkillPrompt` and run the
  command instead of sending. The list shows bare names today, so add a short translated description to each row.
- **Accept when:** a skill with the same name still wins or the clash is shown; an unknown `/word` is sent as text, as
  now; a command never starts because of pasted multi-line text; the keyboard and screen reader work.
- **Security:** only ids in the fixed table can run, never one named by a repository, plugin or model. Commands that
  change permissions are left out.
- **Lead:** touches `media/chat.js` and the send path.

### 2. Quote part of an answer (S)

- **User gets:** select text in an answer, press Quote, and it lands in the message box as a quotation.
- **Source:** [Antigravity 2.12.0](https://antigravity.google/changelog),
  [Kiro `/reply`](https://kiro.dev/docs/reference/slash-commands/).
- **Here today:** whole-answer Copy only; no selection handling in `media/chat.js`.
- **Build:** a chat extra (`quote-answer`) that watches `selectionchange` inside the conversation, shows one button, and
  posts the text. The host validates it with zod, prefixes each line with `> `, and calls `appendToComposer`
  (used by `src/services/composer-reference-commands.ts`).
- **Accept when:** a selection across two messages works; code keeps its line breaks; the draft is kept; a keyboard
  shortcut does the same.
- **Security:** plain text only, with a length limit. Quoted text must not trigger `@file` expansion: test this, because
  an answer can contain `@path` text.

### 3. Side question that knows the conversation (M)

- **User gets:** ask "why did you pick this?" while the agent works, without disturbing it, then bring the answer back.
- **Source:** [Antigravity `/btw`](https://antigravity.google/docs/commands/btw/),
  [Kiro tangent and merge](https://kiro.dev/docs/cli/chat/tangent/),
  [Copilot `/ask`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference).
- **Here today:** `src/services/side-question-command.ts` asks one question in an archived thread, on purpose without
  any context, and opens a document. No follow-up and no way back.
- **Build:** add an "Include this conversation" choice. Take the last messages through the conversation service, redact
  with `redactText`, cap the size, and send them as quoted background with the question through `host.models.ask`. Add
  "Add to chat" on the answer (`appendToComposer`). Follow-ups can come later.
- **Accept when:** the main thread and its run are unchanged; the user sees how much context goes out; the answer is
  added only when asked; a busy run is not queued behind it.
- **Security:** no tools in the side question. Under zero data retention it follows the same rule as chat.

### 4. Find in conversation (S)

- **User gets:** Ctrl+F in the chat panel, with a match count and next or previous.
- **Source:** [Antigravity shortcuts](https://antigravity.google/docs/cheatsheet/),
  [Copilot `/search`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference).
- **Here today:** not found. Alt+Up and Alt+Down step between turns. VS Code's own find widget is an option for editor
  webview panels (`enableFindWidget`), not for a sidebar view, so the sidebar needs its own.
- **Build:** a chat extra with a search box. Collect text nodes in the conversation, mark matches with the CSS Custom
  Highlight API (check it on the 1.106 floor; otherwise highlight the whole turn), and scroll to them.
- **Accept when:** it follows new streamed text without jumping; collapsed parts open when they hold the match; Escape
  returns focus to the message box; the count is announced.
- **Security:** local only, plain text match, no user-supplied regular expression.

### 5. Specs: requirements, design, tasks (M)

- **User gets:** for a bigger feature the agent writes three short files to agree on, then works through the tasks and
  ticks them off. The files stay in the repository for the team.
- **Source:** [Kiro specs](https://kiro.dev/docs/specs/),
  [feature specs](https://kiro.dev/docs/specs/feature-specs/) ("WHEN ... THE SYSTEM SHALL ..." requirements).
- **Here today:** plan mode, plan comments and approval (backlog item 6), goal mode, and a strict plan schema in
  `src/core/implementation-plan.ts`. No saved requirement or design files were found.
- **Build:** commands New spec, Next step and Run next task. Store `.clawai/specs/<name>/requirements.md`, `design.md`
  and `tasks.md`. `src/core/spec-tasks.ts` parses the check-box list; each stage is a normal agent run with a fixed
  prompt; approval of each stage reuses the plan review in `src/services/plan-comment-service.ts`. First version: one
  task at a time, no parallel waves, no property tests.
- **Accept when:** no code is written before the tasks are approved; editing an earlier file marks later ones as out of
  date; a task is ticked only after its run ends well and the user or a done check agrees; hand edits are respected.
- **Security:** `.clawai/` is a protected path, so every write still asks. A spec in a cloned repository is untrusted: it
  is never treated as approved, because approval is stored in the user's own state with a fingerprint of the text.

### 6. Interview me first (S)

- **User gets:** `/interview` makes the agent ask one question at a time about edge cases before it starts.
- **Source:** [Antigravity `/grill-me`](https://antigravity.google/docs/cheatsheet/).
- **Here today:** the `runtime.ask` tool shows a question with 2 to 4 options, but nothing makes the agent use it first.
- **Build:** a second entry in `src/core/built-in-skills.constants.ts` with an argument hint, its description in
  `src/services/built-in-skill-l10n.ts`, and a prompt that limits the number of questions, uses `runtime.ask`, and ends
  with a short summary to confirm. Write our own text.
- **Accept when:** it stops as soon as the user says so; it never asks what the code can answer; no file changes before
  the summary is confirmed.
- **Security:** a prompt is not a guard. Suggest plan mode, which removes the write tools.

### 7. Private files stay private in every tool (M)

- **User gets:** one ignore file that stops the agent reading those files, whichever tool it uses.
- **Source:** [Kiro ignore file](https://kiro.dev/docs/kiroignore/).
- **Here today:** `.clawai/ignore` and the `exclude` setting are applied by `WorkspaceContextService` and a few features
  (merge conflicts, inline completion). No use of either was found in
  `src/infrastructure/vscode-filesystem-tool-executor.ts` or the SDK file tools. From reading the code, the agent can
  still open a listed file with its file tool. **Confirm this first with a failing test.**
- **Build:** a shared `src/core/private-files.ts` (gitignore-style rules, nearest file wins) used by read, list, glob,
  search, stat, mentions, the intelligence index and the SDK file tools. Add an ignore file in the user's profile. Say
  plainly that a shell command can still read a file unless the sandbox blocks it.
- **Accept when:** a direct read says "ignored by your settings"; search and glob leave the names out; links and letter
  case cannot get around it; an unreadable ignore file refuses, as merge conflicts already does.
- **Security:** reduces risk. A repository can add rules, never remove the user's. The agent changing the ignore file
  must ask (`.clawai/` is protected).

### 8. Give the agent the paused debugger (M)

- **User gets:** stopped at a breakpoint, "Ask ClawAI" adds the call stack and variables to the chat.
- **Source:** [VS Code 1.150](https://code.visualstudio.com/updates/v1_150).
- **Here today:** no use of `vscode.debug` was found. Terminal output can be attached the same way.
- **Build:** command `clawAI.attachDebugState`, also in the debug call stack menu. Use `vscode.debug.activeStackItem` and
  the session's `stackTrace`, `scopes` and `variables` requests. Format in `src/core/debug-probes.ts`, modelled on
  `src/core/terminal-reference.ts`, and insert with `appendToComposer`.
- **Accept when:** a running, not paused, session gives a clear notice; depth, count and size are capped; adapters that
  do not answer time out; the user can edit the block before sending.
- **Security:** variables often hold tokens and personal data. Redact, hide values whose names look secret, and never
  send automatically. Read only: never call `evaluate`, which can run code in the program.

### 9. Start from a GitHub issue (M)

- **User gets:** pick an open issue, and the agent starts with its text and link in place.
- **Source:** [Copilot `#` references](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference).
- **Here today:** pull requests are supported through `gh`; reading issues was not found.
- **Build:** command `clawAI.startFromIssue`. Reuse `src/services/pull-request-gh-runner.ts` for `gh issue list` and
  `gh issue view --json`, and `workspace-repository-ref.ts` for the repository. Show a picker, then follow the
  `src/services/open-fix-run.ts` pattern: show the text, open the chat, run with `contextMode: 'none'`.
- **Accept when:** a missing or signed-out `gh` is explained; long issues are cut and say so; nothing is posted back to
  GitHub. Agree with the platform-connections owner so there is one issue source later.
- **Security:** anyone can write a public issue, so this is a prompt-injection path. Quote it, run
  `neutralizeHiddenCharacters` and `neutralizeHtmlComments` (`src/core/external-text.ts`), show the author, and start in
  plan mode by default.

### 10. Interactive command line (M)

- **User gets:** run `clawai` with no arguments and keep talking, instead of one command per question.
- **Source:** [Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference),
  [Kiro](https://kiro.dev/docs/cli/chat/), [Gemini](https://geminicli.com/docs/reference/commands/).
- **Here today:** `-p` is required. `--continue` and `--resume` keep a thread between separate commands.
- **Build:** a plain line-based loop, no full-screen interface. In `src/headless/headless-main.ts`, start
  `src/headless/chat-cli.ts` only when there are no arguments and stdin and stdout are terminals. Keep one
  agent and thread, reuse `confirmOnTerminal` for approvals, and support `/exit`, `/new`, `/model`, `/usage`, `/help`.
  `runHeadlessCli` builds the agent and runs it once in one function; split that first.
- **Accept when:** scripts and pipes behave exactly as today; the first Ctrl+C stops the run, the second leaves; one
  reader owns stdin, so an approval cannot swallow the next prompt; the exit code contract is unchanged.
- **Security:** same grants and permission modes as `-p`, with `ask` as the default here. Strip terminal control codes
  from model and tool output. Do not save typed text to disk in the first version.

### 11. What did I do today (S)

- **User gets:** a short report of the last day's runs: done, unfinished, failed, files changed. Ready for a standup.
- **Source:** [Copilot `/chronicle standup`](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/chronicle).
- **Here today:** a recap of one session (`src/core/session-recap.ts`) and a run history search. No report over a period.
- **Build:** `src/core/daily-report.ts` groups `host.studio.journals.list()` by day, project and outcome, using
  facts from `summarizeRun` (`src/core/session-recap.ts`). Open the result as a Markdown document. No model is needed, so it is free and exact.
- **Accept when:** an empty day says so; damaged journals are skipped and counted; only the current workspace is shown
  unless the user asks for all; times are local.
- **Security:** journals are encrypted at rest and the export is redacted: use the same redaction. Under zero data
  retention say why there is nothing to show.

### 12. Pipe text into the command line (S)

- **User gets:** `npm test 2>&1 | clawai -p "why does this fail?"` works.
- **Source:** none of the pages read describes it. The
  [Gemini headless page](https://geminicli.com/docs/cli/headless/) does not document piping. This is our own suggestion
  from reading the CLI, and it fits the scripts and CI that all four products target.
- **Here today:** stdin is only read for approvals. Piped text is ignored without a word.
- **Build:** in `src/headless/headless-main.ts`, when stdin is not a terminal, read it with a size and time limit and pass
  it to `resolveHeadlessInputs` as a quoted attachment to the prompt. Add `--no-stdin`. Update `docs/HEADLESS.md`.
- **Accept when:** CI jobs with an open but silent stdin do not hang; binary input is refused; text over the limit is cut
  at the start, not the end, and says so; approvals are still refused when no person is there.
- **Security:** piped text is untrusted data and never adds a grant. Mask secrets with `redactText` before sending.

## Everything else we do not have

| Feature                              | What the user gets                                            | Seen in                                                                                                                                                                                                 | Reach                    | Size | Security                                            | Builds on                                                              |
| ------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ---- | --------------------------------------------------- | ---------------------------------------------------------------------- |
| Choose when to summarize             | A percentage at which long chats are compacted                | [Kiro](https://kiro.dev/docs/compaction/)                                                                                                                                                               | Ext                      | S    | Low                                                 | `src/core/compaction-trigger.ts`                                       |
| Learn from my corrections            | Suggests rules from repeated mistakes                         | [Antigravity `/learn`](https://antigravity.google/docs/cheatsheet/), [Copilot](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/chronicle)                                        | Ext                      | M    | High: memory poisoning; keep exact-text approval    | project memory (backlog 14)                                            |
| Actions on file create, save, delete | Runs a command when the agent touches matching files          | [Kiro hooks](https://kiro.dev/docs/hooks/types/)                                                                                                                                                        | Ext                      | M    | Medium: user settings only                          | `src/core/lifecycle-hook.ts`                                           |
| Usage heatmap                        | Which days and hours were busy                                | [Gemini `/stats heatmap`](https://geminicli.com/docs/reference/commands/)                                                                                                                               | Ext for local runs       | S    | Low                                                 | run journals                                                           |
| Cost advice                          | Where tokens went and how to spend less                       | [Copilot](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/chronicle)                                                                                                             | Ext                      | M    | Low; no money computed in the panel                 | `src/core/usage-attribution.ts`                                        |
| Copy conversation from here          | Fork a chat and try another direction                         | [Antigravity 2.39](https://antigravity.google/changelog), [Copilot `/fork`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)                                   | Server for an exact copy | M    | Low                                                 | `src/core/conversation-rewind.ts`                                      |
| List and clean CLI sessions          | See, resume and delete past CLI runs                          | [Copilot](https://raw.githubusercontent.com/github/copilot-cli/main/changelog.md), [Antigravity](https://antigravity.google/changelog)                                                                  | Ext                      | S    | Low                                                 | `src/headless/headless-session-store.ts` (keeps one thread per folder) |
| Shell completion                     | Tab completes CLI options                                     | [Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)                                                                                                     | Ext                      | S    | Low                                                 | `src/headless/headless-args.constants.ts`                              |
| Progress in the terminal tab         | Taskbar or tab shows a run in progress                        | [Antigravity 1.5.28](https://antigravity.google/changelog) _(listing)_                                                                                                                                  | Ext                      | S    | Low                                                 | `src/headless/headless-output.ts`                                      |
| Use our agent in Zed or JetBrains    | Our CLI as an Agent Client Protocol server                    | [Kiro](https://kiro.dev/docs/cli/), [Antigravity `agy acp`](https://antigravity.google/changelog)                                                                                                       | Ext                      | L    | Medium: approvals must reach the other editor       | `src/sdk/create-agent.ts`; owner decision so far is VS Code only       |
| Interactive views from MCP servers   | A connected tool can show a small interface                   | [Antigravity 2.34](https://antigravity.google/changelog), [Copilot app](https://github.blog/changelog/2026-12-16-mcp-apps-in-ghcp-app-public-preview/), [Kiro](https://kiro.dev/changelog/) _(listing)_ | Ext                      | L    | High: outside HTML; needs strict isolation          | `src/infrastructure/mcp/`                                              |
| Scripted tool calls                  | A small program chains many tool calls and filters the output | [VS Code 1.151](https://code.visualstudio.com/updates)                                                                                                                                                  | Server and Ext           | L    | High: every inner call needs its own approval check | `runtime-tool-router.ts`                                               |
| Saved multi-agent workflows          | Repeatable workflows with pause, resume and retry             | [Kiro](https://kiro.dev/docs/reference/slash-commands/), [Antigravity 2.32](https://antigravity.google/changelog)                                                                                       | Ext                      | L    | Medium: budget limits                               | `src/sdk/orchestrate.ts`, saved workflows                              |
| Agent handoffs                       | One custom agent passes the work to the next                  | [VS Code 1.151](https://code.visualstudio.com/updates)                                                                                                                                                  | Ext                      | M    | Medium: the next agent keeps its own limits         | `src/core/file-agent.ts`                                               |
| Two-way voice                        | Talk with the agent and hear answers                          | [Antigravity 2.29](https://antigravity.google/changelog)                                                                                                                                                | Server                   | L    | Medium: audio is personal data                      | dictation only today                                                   |
| Continue on another device           | Pick up a local session in a browser                          | [VS Code 1.151](https://code.visualstudio.com/updates), [Antigravity Remote Control](https://antigravity.google/changelog)                                                                              | Server                   | L    | High: remote approval                               | pairing and remote control                                             |
| Cloud sessions                       | Work continues with the computer off                          | [Kiro](https://kiro.dev/docs/cli/), [Antigravity](https://antigravity.google/changelog)                                                                                                                 | Server                   | L    | High                                                | rows F095, F098 and F100                                               |
| Import memories                      | Bring notes from another tool, checked before saving          | [Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference), [Kiro 1.7.25](https://kiro.dev/changelog/)                                                         | Ext                      | S    | High: imported text is untrusted                    | project memory (backlog 14)                                            |
| Hide details while presenting        | Hides model and quota details on screen                       | [Copilot `/streamer-mode`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)                                                                                    | Ext                      | S    | Low                                                 | `src/core/view-density.ts`                                             |

## Overlap with the other December report

Seen in these products too, with a brief already in the
[Windsurf, Cline and others report](competitors-2026-12-windsurf-cline-others.md):

- Commit message button: [VS Code](https://code.visualstudio.com/docs/sourcecontrol/staging-commits).
- Improve my prompt: [Copilot `/refine`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference).
- Rules for some files only: [Kiro steering](https://kiro.dev/docs/steering/) and
  [VS Code instructions](https://code.visualstudio.com/docs/copilot/customization/custom-instructions) (`applyTo`, or
  `paths` in `.claude/rules`).
- Keep the computer awake:
  [Copilot `/keep-alive`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference).

Three products in this report and several in the other one have file-specific rules, so that item deserves a high place.

## What was not checked

- The oldest part of the Copilot CLI changelog, the end of its command reference, and Kiro changelog pages 3 to 26.
- The GitHub changelog was read as titles only. GitHub's cloud coding agent and code review were covered in November;
  only new titles were scanned here.
- Whether each feature needs a paid plan, and how well any of them works.

Review when: a listed proposal is approved or built, or a new competitor report is added.

Last verified 2026-12-24 (status table only; the vendor claims were not re-read).
