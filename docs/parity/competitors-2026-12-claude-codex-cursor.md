# Claude Code, Codex and Cursor: features we do not have (2026-12-23)

Research only. Nothing here is approved or scheduled. It adds to, and does not repeat, the
[2026-12-05 backlog](../plans/2026-12-05-feature-backlog.md), the [roadmap](../ROADMAP.md) and the November inventory in
the ClawAI repository (`<clawai>/docs/implementation/coding-agent-parity-research-2026-11.md`).

## Status on 2026-12-24 (1.148.0)

The twelve first-to-build items were released in 1.147.0 and 1.148.0 under the names below (files and settings are in each feature page). Every other "we do not have" row in this report is still missing and was never approved. Names of files the briefs proposed were changed to the real ones.

| Item                                           | Status                                      | Feature page                                                                       |
| ---------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1 Suggested next prompt                        | Done                                        | [next-prompt-and-side-question](../wiki/features/next-prompt-and-side-question.md) |
| 2 Built-in slash commands                      | Done                                        | [slash-commands](../wiki/features/slash-commands.md)                               |
| 3 Find in conversation                         | Done                                        | [chat-navigation](../wiki/features/chat-navigation.md)                             |
| 4 Import from other agents                     | Done                                        | [import-from-other-agents](../wiki/features/import-from-other-agents.md)           |
| 5 Review the session changes                   | Done                                        | [review-all-changes](../wiki/features/review-all-changes.md)                       |
| 6 Read my terminal and open files              | Done                                        | [editor-readers](../wiki/features/editor-readers.md)                               |
| 7 Debug mode                                   | Done                                        | [debug-mode](../wiki/features/debug-mode.md)                                       |
| 8 Branch a conversation                        | Done                                        | [conversation-branch](../wiki/features/conversation-branch.md)                     |
| 9 Rules for certain files                      | Done                                        | [scoped-rules](../wiki/features/scoped-rules.md)                                   |
| 10 Code block actions and bookmarks            | Done                                        | [chat-navigation](../wiki/features/chat-navigation.md)                             |
| 11 CLI for scripts                             | Done                                        | [cli-scripts-and-chat](../wiki/features/cli-scripts-and-chat.md)                   |
| 12 Pin and unpin chats                         | Done                                        | [chat-navigation](../wiki/features/chat-navigation.md)                             |
| Next in line: worktree files and setup         | Done                                        | [worktrees-ready-to-run](../wiki/features/worktrees-ready-to-run.md)               |
| Next in line: chats that return after a reload | Not checked                                 | none                                                                               |
| Next in line: queue editing, doctor            | Missing (no such command in `package.json`) | none                                                                               |

Where the code is: `src/services/features/` (one `*-feature.ts` per feature, registered in `src/services/register-features.ts`). Status checked by search on 2026-12-24, not by running the editor.

## How to read it

- **Basis.** Official public pages read on 2026-12-23 ([sources](#sources)). No product was installed or run.
- **"Missing"** means a text search of `src/`, `media/` and `package.json` found nothing that does it. It was not proven in
  a running editor, and about 29 other agents were editing the tree at the time. Search again before starting an item.
- **Where:** `Ext` = extension or CLI only, using backend routes this client already calls. `Server` = needs backend work.
- **Size** is an unvalidated estimate for one engineer with tests, translations and docs: S up to 2 days, M 3 to 5 days,
  L 1 to 3 weeks.
- **Top** marks the twelve proposed first.
- **Cursor.** `cursor.com/docs` now redirects to `docs.grok.com/build`, where the product is called Grok Build. Its
  changelog says Grok Build was unified with Cursor's agent harness on 2026-11-30 [U4]. `cursor.com/changelog` still
  answers under the Cursor name. Rows cite whichever page was read.

## Already here, or being built now

Not counted as gaps:

- **Here already:** prompt history with the arrow keys, `@` files, message queue, steering a running task, side questions,
  session recap, focus view, output styles (concise, explanatory, learning), reopen closed chat, chat groups, transcript
  export, rewind, scheduled tasks with cron, session worktrees, plugins and marketplaces, notebooks, cross-window messages,
  fallback models, remote control and pairing, worktree isolation for sub-agents, reading `CLAUDE.md` and `AGENTS.md`.
- **Backlog, in progress (wave 1):** protected paths, full approval cards, fix from problems and tests, context meter,
  accept or reject per change, plan comments, review my changes, merge conflicts, sandbox defaults, reviewed auto mode,
  agents overview, goal mode, more hooks, project memory, browser evidence, Mermaid and math, code actions, Tab completion.
- **Feature files exist, so treated as in progress:** CI watch, pull request review, model team, run recovery, platform
  connections and workflows, file and media creation, desktop screen, diagnostic reports.

## Gaps in the chat panel

| #   | Feature                          | What the user gets                                                         | Seen in        | Where  | Size | Security notes                                                                   | Builds on                                                              | Top |
| --- | -------------------------------- | -------------------------------------------------------------------------- | -------------- | ------ | ---- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --- |
| G1  | Suggested next prompt            | After an answer, a grey next request; Tab accepts it                       | [C2] [C5] [O1] | Ext    | S    | Costs tokens, so off by default. Never sent unless the user presses Send         | `feature-host.types.ts` (`models.ask`), a new extra                    | 1   |
| G2  | Built-in slash commands          | `/compact`, `/usage`, `/plan` and ready-made skills appear when typing `/` | [C3] [O2] [U1] | Ext    | S    | Fixed list of our own command ids. A repository skill cannot take over an action | `built-in-skills.constants.ts`, `mention-suggestion-service.ts`        | 2   |
| G3  | Find in conversation             | Ctrl+F inside a long chat, with a match counter                            | [C4] [U2]      | Ext    | S    | Highlight with DOM ranges, never `innerHTML`                                     | A new extra over `#conversation`                                       | 3   |
| G4  | Branch a conversation            | Try another approach from any message; the original stays                  | [C3] [O1] [O2] | Ext    | M    | Re-sends old text, so redact, mark as history and show the cost                  | `transcript-export.ts`, `thread-client.ts`                             | 8   |
| G5  | Code block actions and bookmarks | Copy one block, insert it at the cursor, bookmark an answer                | [C4] [O2]      | Ext    | S    | Insert is a user click, through the reviewed edit path                           | `media/extras/answer-rich.js`, `safe-edit-service.ts`                  | 10  |
| G6  | Pin and unpin chats              | Important chats stay at the top                                            | [O1]           | Ext    | S    | None new. The existing route already accepts `isPinned`                          | `thread-client.ts`, `thread-list.ts`, `thread-organization-command.ts` | 12  |
| G7  | Edit and reorder the queue       | Change or drag a waiting message; today it can only be removed             | [C2] [O1]      | Ext    | S    | An edited message goes through admission again                                   | `generation-queue.ts`, `generation-scheduler.ts`                       |     |
| G8  | Chats return after a reload      | Open chat tabs come back when the window reloads                           | [C4]           | Ext    | S    | Restore the thread id only, re-check the account, never resume an approval       | `chat-view-provider.ts` (no panel serializer found)                    |     |
| G9  | Auto-archive old chats           | The list tidies itself after a number of idle days                         | [C4] [C5]      | Ext    | S    | Archive only, never delete; skip pinned and running chats                        | `thread-organization-command.ts`                                       |     |
| G10 | Choose attached editor text      | Drop the selection or open file from one message; ignored files stay out   | [C4] [C5]      | Ext    | S    | Reduces exposure                                                                 | `context-mode.ts`, `context-collector.ts`                              |     |
| G11 | Search all past chats            | Find a chat by what was said, not only its title                           | [U2] [O1]      | Server | M    | Account-scoped search; a local index would conflict with zero retention          | `thread-client.ts`                                                     |     |
| G12 | Shareable chat link              | Send a read-only copy of a chat                                            | [O1] [U1]      | Server | M    | Redact, expire, revoke, warn before publishing                                   | `transcript-export.ts`, `artifact-client.ts`                           |     |
| G13 | Sounds and system alerts         | Hear or see that a run finished while in another app                       | [C5] [O1]      | Ext    | S    | No code, path or prompt text in the alert                                        | `notification-controller.ts`, `user-notification.ts`                   |     |
| G14 | Live voice conversation          | Talk with the agent and hear progress                                      | [U3] [O1]      | Server | L    | Microphone consent; speech cannot approve a tool                                 | `voice-dictation.ts`                                                   |     |

## Gaps in agent work and context

| #   | Feature                         | What the user gets                                                                   | Seen in        | Where  | Size | Security notes                                                                                | Builds on                                                           | Top |
| --- | ------------------------------- | ------------------------------------------------------------------------------------ | -------------- | ------ | ---- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --- |
| G15 | Import from other agents        | Bring rules, skills and MCP servers from Claude Code, Codex or Cursor                | [C3] [O1] [O2] | Ext    | M    | Never import permissions, hooks or secrets. MCP entries are shown and land switched off       | `skill-definition.ts`, `mcp-config.ts`, `clawai-initializer.ts`     | 4   |
| G16 | Review the session's changes    | One diff of every file the agent edited in this chat                                 | [C4] [C5]      | Ext    | M    | Read-only. Must say that shell-made changes may be missing                                    | `file-transaction-service.ts`, `diff-preview-provider.ts`           | 5   |
| G17 | Read my terminal and open files | "Why did my build fail?" without pasting anything                                    | [C4] [O1]      | Ext    | M    | Output can hold secrets: ask every time, redact, bound the size, mark untrusted               | `vscode-terminal-capture.ts`, `redaction.ts`                        | 6   |
| G18 | Debug mode                      | The agent forms theories, adds logs, asks you to reproduce, then fixes and cleans up | [U5]           | Ext    | M    | Log values can hold secrets. Clean-up is checked, not assumed. No listening port in version 1 | `built-in-skills.constants.ts`, `safe-edit-service.ts`              | 7   |
| G19 | Rules for certain files         | A rule loads only when matching files are in play; Cursor `.mdc` rules are honored   | [U6]           | Ext    | M    | Repository text: advice only, never a grant. Bounded matching, no slow patterns               | `knowledge-chunks.ts`, `glob-match.ts`                              | 9   |
| G20 | Worktree files and setup        | New worktrees get chosen ignored files and run a setup command                       | [C6] [O3]      | Ext    | M    | `.env` copies are secrets: the user confirms the list. Setup is a command and needs approval  | `worktree-tool-executor.ts`, `vscode-sub-agent-worktree-adapter.ts` |     |
| G21 | Project action buttons          | One click to start the app or run the tests                                          | [O3]           | Ext    | S    | A repository-defined command always shows and asks first                                      | `workflow-service.ts`, `process-supervisor-service.ts`              |     |
| G22 | Move a command to background    | Free the agent while a slow build goes on                                            | [C2] [C4]      | Ext    | M    | Keep the original approval, sandbox and time limit                                            | `command-yield.ts`, `process-supervisor-service.ts`                 |     |
| G23 | Run my own command from chat    | `! npm test` runs it and gives the agent the output                                  | [C2]           | Ext    | M    | User-typed only; pasted or model text must not trigger it. Redact output                      | `agent-terminal.ts`, `terminal-reference.ts`                        |     |
| G24 | Continue after the limit resets | A stopped run goes on by itself when allowed again                                   | [C1] [C2]      | Server | M    | Opt in, once, with a spend cap. No reset time was found in our refusal type                   | `limit-refusal.ts`, `scheduled-task-service.ts`                     |     |
| G25 | Permission rules screen         | See, add and remove rules, and learn why a call asked                                | [C3] [C5]      | Ext    | M    | Edits user rules only; cannot weaken organization or protected-path rules                     | `policy-v2.ts`, `project-policy-service.ts`                         |     |
| G26 | Suggest fewer prompts           | Proposes a short allow list from past approvals                                      | [C3]           | Ext    | M    | Read-only calls only; the user accepts each row                                               | `run-journal-service.ts`, `policy-rule-match.ts`                    |     |
| G27 | Large change in parallel        | Splits a wide refactor into units, each in its own worktree                          | [C3]           | Ext    | L    | Spend limit, plan approval, no automatic merge                                                | `orchestrate-engine.ts`, `sub-agent-coordinator-service.ts`         |     |
| G28 | Run and verify the app          | Builds, opens and checks the app, and remembers how                                  | [C3]           | Ext    | M    | The remembered recipe is a command; each run follows normal approval                          | `development-service-manager.ts`, `browser-controller-service.ts`   |     |
| G29 | Point at the page and ask       | Click an element, write a note, get the code changed                                 | [U7] [O1]      | Ext    | L    | Page text is untrusted; allowed origins only; screenshots follow retention                    | `browser-reference.ts`, `browser-evidence-comment.ts`               |     |
| G30 | Custom modes                    | Pin a skill so it applies to every message in a chat                                 | [U3]           | Ext    | S    | A pinned skill grants no tool; show it at all times                                           | `skill-catalog-service.ts`, `output-style-catalog.ts`               |     |
| G31 | Add a second folder to a run    | Give one run access to another folder                                                | [C3] [O2]      | Ext    | M    | Widens reach: user only, per session, same write guards                                       | `workspace-scope-service.ts`                                        |     |
| G32 | Record a workflow as a skill    | Show it once, reuse it later                                                         | [O1]           | Ext    | L    | Recording captures private data: visible, bounded, reviewed before saving                     | `saved-workflow.ts`, `skill-definition.ts`                          |     |
| G33 | MCP events                      | The agent reacts when a connected service changes                                    | [C7]           | Ext    | L    | An event is untrusted and cannot start a write                                                | `mcp-protocol.ts`, `monitor-tool-executor.ts`                       |     |

## Gaps in the CLI, setup and reports

| #   | Feature                  | What the user gets                                                     | Seen in   | Where | Size | Security notes                                                              | Builds on                                                    | Top |
| --- | ------------------------ | ---------------------------------------------------------------------- | --------- | ----- | ---- | --------------------------------------------------------------------------- | ------------------------------------------------------------ | --- |
| G34 | CLI for scripts          | Pipe input in, get checked JSON or a file with only the answer         | [O2] [O4] | Ext   | M    | Piped text is untrusted data. Existing files are not overwritten by default | `headless-args.ts`, `headless-output.ts`, `headless-main.ts` | 11  |
| G35 | Doctor                   | One check of sign-in, network, trust, sandbox, git and MCP, with fixes | [C3] [O2] | Ext   | M    | Redact the report; run no repository program                                | `server-readiness-service.ts`, `sandbox-capability.ts`       |     |
| G36 | Interactive terminal app | A full chat in the terminal, not only one prompt per run               | [C2] [O2] | Ext   | L    | Escape sequences in model output must be neutralized                        | `headless-session.ts`, `terminal-output.ts`                  |     |
| G37 | Shell completion         | Tab completes `clawai` flags                                           | [O2]      | Ext   | S    | Generated from a fixed list                                                 | `headless-args.constants.ts`                                 |     |
| G38 | Safe mode                | Start with every customization off to find what broke                  | [C1]      | Ext   | S    | Must keep organization rules and protections on                             | `workspace-plugins.ts`, `workspace-lifecycle-hooks.ts`       |     |
| G39 | Usage insights           | A local report: what you use, what fails, what to try                  | [C3] [O1] | Ext   | M    | Local only, honors zero retention, no upload                                | `run-journal-service.ts`, `usage-attribution.ts`             |     |
| G40 | Skill cost check         | Shows skills that fill context but are rarely used                     | [C1] [C3] | Ext   | S    | None new                                                                    | `skill-catalog-service.ts`, `context-meter.ts`               |     |
| G41 | Plugin tests             | Score a plugin with and without it                                     | [C1]      | Ext   | M    | Runs in a throwaway workspace with a spend limit                            | `orchestrate-runner.ts`, `plugin-manifest.ts`                |     |
| G42 | Plugin install link      | Open a link, see the plugin, confirm                                   | [C5]      | Ext   | S    | ADR 0001 allows navigation only, so this needs a decision first             | `deep-link.ts`, `plugin-marketplace-service.ts`              |     |

## Gaps that need our server

Hosted cloud agents, cron and event triggers, runners and the mobile app are already in the roadmap (F095, F097 to F100) and
are not repeated. New on the vendor pages:

| #   | Feature                       | What the user gets                                       | Seen in   | Size | Security notes                                            | Builds on                        |
| --- | ----------------------------- | -------------------------------------------------------- | --------- | ---- | --------------------------------------------------------- | -------------------------------- |
| G43 | Team chat with one agent      | Several people steer one run from Slack, Teams or GitHub | [U3]      | L    | Rights of the person steering, not of the bot             | `channel-client.ts`              |
| G44 | Build and publish an app      | An idea becomes a live link                              | [U3] [O1] | L    | Hosting, abuse handling, secret scan before publishing    | `artifact-client.ts`             |
| G45 | Live shared result pages      | A page that updates while the agent works                | [C1]      | L    | Isolated origin, expiry, private by default               | `artifact-publication.ts`        |
| G46 | Deploy health per change      | See whether a merged pull request broke an environment   | [U3]      | L    | Read-only deployment credentials                          | `ci-watch.ts`                    |
| G47 | Reviews on every pull request | A bot reviews each pull request without being asked      | [U3]      | L    | Pull request text is untrusted; the reviewer never pushes | `pull-request-review-feature.ts` |
| G48 | Shared team projects          | One long project, many agents, one plan                  | [U3] [U4] | L    | Membership and spend limits per project                   | `agent-board.ts`                 |

## The twelve to build first

Chosen by three filters: extension or CLI only, size S or M, and visible in ordinary use.

1. Suggested next prompt (G1)
2. Built-in slash commands (G2)
3. Find in conversation (G3)
4. Import from Claude Code, Codex and Cursor (G15)
5. Review the session's changes (G16)
6. Read my terminal and open files (G17)
7. Debug mode (G18)
8. Branch a conversation (G4)
9. Rules for certain files (G19)
10. Code block actions and bookmarks (G5)
11. CLI for scripts (G34)
12. Pin and unpin chats (G6)

Next in line: worktree files and setup (G20), chats that return after a reload (G8), queue editing (G7), doctor (G35).

## What was not checked

- Claude Code changelog: versions 2.1.347 to 2.1.354 were read, plus the weekly digests from March to 11 September 2026.
  Versions between those two ranges were not read.
- Codex CLI release notes live on GitHub and were not read; CLI facts come from the command reference.
- Cursor changelog: 3 August to 7 December 2026. The Grok Build changelog hides 198 older releases.
- Cursor commit-message generation, inline edit and queue pages did not turn up in the documentation index, so nothing is
  claimed about them.
- Some long pages were summarized by a fetch tool; check the source page before copying any exact limit or flag.

## Sources

All read on 2026-12-23.

- [C1] Claude Code weekly digest: <https://code.claude.com/docs/en/whats-new>
- [C2] Claude Code interactive mode: <https://code.claude.com/docs/en/interactive-mode>
- [C3] Claude Code commands: <https://code.claude.com/docs/en/commands>
- [C4] Claude Code in VS Code, guide: <https://code.claude.com/docs/en/vs-code-guide>
- [C5] Claude Code in VS Code, settings: <https://code.claude.com/docs/en/vs-code-settings>
- [C6] Claude Code worktrees: <https://code.claude.com/docs/en/worktrees>
- [C7] Claude Code changelog: <https://code.claude.com/docs/en/changelog>
- [O1] Codex and ChatGPT changelog: <https://learn.chatgpt.com/docs/changelog>
- [O2] Codex commands, CLI and IDE: <https://learn.chatgpt.com/docs/developer-commands>
- [O3] Codex local environments: <https://learn.chatgpt.com/docs/environments/local-environment>
- [O4] Codex non-interactive mode: <https://learn.chatgpt.com/docs/non-interactive-mode>
- [U1] Grok Build modes and commands: <https://docs.grok.com/build/modes-and-commands>
- [U2] Conversation search: <https://docs.grok.com/build/agents-window/help/ai-features/conversation-search>
- [U3] Cursor changelog, pages 1 to 3: <https://cursor.com/changelog>
- [U4] Grok Build changelog: <https://grok.com/product/build/changelog>
- [U5] Debug mode: <https://docs.grok.com/build/agents-window/agent/debug-mode>
- [U6] Rules: <https://docs.grok.com/build/agents-window/rules>
- [U7] Design mode: <https://docs.grok.com/build/agents-window/agent/design-mode>

Review when: a listed proposal is approved or built, or a new competitor report is added.

Last verified 2026-12-24 (status table only; the vendor claims were not re-read).
