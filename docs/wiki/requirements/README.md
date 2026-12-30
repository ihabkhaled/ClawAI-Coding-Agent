# Requirements

What this answers: every capability the project has promised or planned, what state it is in the code at 1.148.0, and which page describes it. Part of the [project wiki](../index.md).

## How to read it

Each row has one status, checked against the code on 2026-12-24 (a search of `src/`, `package.json` and the tests, not a run in the editor):

- **Done:** built, registered and reachable by a user, with a feature page.
- **Partial:** the extension half is done; the rest needs a ClawAI backend change or a product decision.
- **Built, not wired:** the code exists but nothing a user can reach turns it on (switch off, or never registered).
- **Missing:** nothing in the code does it. A proposal that no one approved is also marked missing.

A promise lives in one of four places: the parity audits (`docs/parity/AUDIT_*.md`, rows F001 to F108), the 2026-12-05 backlog (`docs/plans/2026-12-05-feature-backlog.md`), the December competitor reports (`docs/parity/competitors-2026-12-*.md`, proposals, never approved) and the retirement check list for the old chat engine (`docs/plans/2026-11-29-legacy-chat-retirement-checklist.md`). The rules every change must meet are in [docs/RULES.md](../../RULES.md).

## 1. What the code holds

| Surface                  | Count in the code | Where it is counted                                                                                |
| ------------------------ | ----------------- | -------------------------------------------------------------------------------------------------- |
| Commands                 | 152               | `contributes.commands` in `package.json`                                                           |
| Settings                 | 84                | `contributes.configuration` in `package.json` ([settings guide](../../guide/settings.md))          |
| Views                    | 12                | `contributes.views` in `package.json`                                                              |
| View containers          | 2                 | activity bar and secondary side bar                                                                |
| Keybindings              | 12                | `contributes.keybindings` in `package.json`                                                        |
| Walkthrough steps        | 9                 | `contributes.walkthroughs` in `package.json`                                                       |
| Registered feature files | 49                | `src/services/features/*-feature.ts`, listed in `src/services/register-features.ts`                |
| Feature pages            | 94                | `docs/wiki/features/` ([index](../features/README.md))                                             |
| JSON schemas             | 8                 | `schemas/` (plugin, marketplace, policy, workflow, mcp, agents, headless events, orchestrate plan) |
| Parity rows              | 108               | 99 done, 9 partial (section 2)                                                                     |

`docs/parity/SURFACE_INVENTORY.md` is the generated list of every command, setting, view and keybinding with its test evidence. Its header says 118 rows have no test; that is a gap in the tests, not in the register (see [drift](../drift/README.md)).

## 2. Parity rows F001 to F108

Source: the four audits `docs/parity/AUDIT_F001_F031.md`, `AUDIT_F032_F055.md`, `AUDIT_F056_F087.md`, `AUDIT_F088_F108.md`. Recounted on 2026-12-24 with the method in `docs/parity/HANDOVER.md`: **99 done, 9 partial, none missing.** The 99 done rows each have a feature page; find one by area in the [feature index](../features/README.md).

| Row  | Capability                                | Status in the code | What is left                                                                                                                                                                                                                          | Page                                                                                                |
| ---- | ----------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| F030 | Computer use (desktop)                    | Built, not wired   | The tool is built and its switch `DESKTOP_SCREEN_RELEASED` is false in `src/core/desktop-screen.constants.ts`. The release lead turns it on only after the 55 abuse cases pass. Browser click, type, scroll and screenshots are done. | [desktop-screen](../features/desktop-screen.md), [ADR 0010](../../adr/0010-desktop-computer-use.md) |
| F093 | Automatic prompt caching                  | Partial            | Parsing and display done (1.110.0, 1.111.0). Live proof with the backend switch on is missing.                                                                                                                                        | [billing-usage-receipts](../features/billing-usage-receipts.md)                                     |
| F095 | Resume cloud sessions                     | Partial            | Needs the chat service to take a repository reference and return the runner's capabilities.                                                                                                                                           | [scheduler-routines-cloud-runners](../features/scheduler-routines-cloud-runners.md)                 |
| F097 | Mobile app integration                    | Partial            | Pairing QR and link done. A native mobile app does not exist.                                                                                                                                                                         | [channels-mobile-pairing](../features/channels-mobile-pairing.md)                                   |
| F098 | Cloud coding sessions                     | Partial            | Handoff and stop done. Hosted runners, cloning and teardown are backend work.                                                                                                                                                         | [scheduler-routines-cloud-runners](../features/scheduler-routines-cloud-runners.md)                 |
| F099 | Routines                                  | Partial            | Prompt routines done. Client-side cron parsing exists (`src/core/cron-expression.ts`); the backend cron and repository-event triggers are not confirmed.                                                                              | [scheduler-routines-cloud-runners](../features/scheduler-routines-cloud-runners.md)                 |
| F100 | Self-hosted runners                       | Partial            | Needs runner registration, attestation, an update channel and an organization policy table on the backend.                                                                                                                            | [scheduler-routines-cloud-runners](../features/scheduler-routines-cloud-runners.md)                 |
| F101 | Desktop, JetBrains, Slack, GitHub, GitLab | Partial            | GitHub, GitLab and Slack done. JetBrains and a desktop app are separate products, not started.                                                                                                                                        | [channels-mobile-pairing](../features/channels-mobile-pairing.md)                                   |
| F108 | OpenTelemetry and team analytics          | Partial            | The client exports cost when present; the backend does not return provider cost at settlement.                                                                                                                                        | [telemetry-diagnostics-feedback](../features/telemetry-diagnostics-feedback.md)                     |

Rows that left the open list: F067 panel placement (1.122.0, chat can live in the secondary side bar, see [webview-views-commands](../features/webview-views-commands.md)) and F081 plugin marketplaces (1.252.0 of the ClawAI platform serves the allow-list, see [plugins-hooks](../features/plugins-hooks.md)).

## 3. The 2026-12-05 backlog, items 1 to 19

Source: `docs/plans/2026-12-05-feature-backlog.md` (a proposal when written). Delivery record: [docs/changes/2026-12-05-feature-backlog-wiring.md](../../changes/2026-12-05-feature-backlog-wiring.md) and the 1.147.0 entry of `CHANGELOG.md`, which registered the features that had been built but left unwired.

| #   | Capability                               | Status in the code | Evidence                                                                                                                                                                       | Page                                                                                |
| --- | ---------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| 1   | Protected write paths                    | Done               | `src/core/protected-paths*.ts`                                                                                                                                                 | [protected-paths](../features/protected-paths.md)                                   |
| 2   | Approval cards that show the real effect | Done               | `tests/unit/approval-card.test.ts`                                                                                                                                             | [permission-modes-approvals](../features/permission-modes-approvals.md)             |
| 3   | Fix with ClawAI from problems and tests  | Done               | `src/services/features/fix-with-clawai-feature.ts`                                                                                                                             | [fix-with-clawai](../features/fix-with-clawai.md)                                   |
| 4   | Context meter                            | Done               | `src/services/features/context-meter-feature.ts`                                                                                                                               | [context-meter](../features/context-meter.md)                                       |
| 5   | Per-change accept and reject             | Done               | `src/services/features/hunk-review-feature.ts`                                                                                                                                 | [edits-review-undo](../features/edits-review-undo.md)                               |
| 6   | Comment on a plan before it runs         | Done               | `src/services/features/plan-comments-feature.ts`                                                                                                                               | [plan-comments](../features/plan-comments.md)                                       |
| 7   | Review my changes                        | Done               | `src/services/features/review-my-changes-feature.ts`                                                                                                                           | [review-my-changes](../features/review-my-changes.md)                               |
| 8   | Resolve merge conflicts                  | Done               | `src/services/features/merge-conflicts-feature.ts`                                                                                                                             | [merge-conflicts](../features/merge-conflicts.md)                                   |
| 9   | Sandbox on by default, with site rules   | Done               | Site rules (`allowedHosts`, `deniedHosts`) ship, and `clawAI.commandSandbox.mode` now defaults to `auto`. The one-time offer is gone because there is nothing left to turn on. | [sandbox-redaction-secrets](../features/sandbox-redaction-secrets.md)               |
| 10  | Reviewed auto mode                       | Done               | `src/services/features/reviewed-auto-mode-feature.ts`                                                                                                                          | [reviewed-auto-mode](../features/reviewed-auto-mode.md)                             |
| 11  | Agents overview                          | Done               | `src/services/features/agents-overview-feature.ts`                                                                                                                             | [agents-overview](../features/agents-overview.md)                                   |
| 12  | Goal mode in the panel                   | Done               | `src/services/features/goal-mode-feature.ts`                                                                                                                                   | [goal-mode](../features/goal-mode.md)                                               |
| 13  | More hook events                         | Done               | Ten events: four run and tool events plus six new ones in `src/core/lifecycle-hook-events.constants.ts`                                                                        | [plugins-hooks](../features/plugins-hooks.md)                                       |
| 14  | Suggested project memory                 | Done               | `src/services/features/project-memory-feature.ts`; setting `clawAI.projectMemorySuggestions` (default true)                                                                    | [knowledge-notes-memory](../features/knowledge-notes-memory.md)                     |
| 15  | Browser evidence walkthrough             | Done               | `src/services/features/browser-evidence-feature.ts`; kept 7 days by default                                                                                                    | [browser-evidence](../features/browser-evidence.md)                                 |
| 16  | Mermaid and math in answers              | Done               | `src/services/features/answer-rich-feature.ts`                                                                                                                                 | [diagrams-and-math](../features/diagrams-and-math.md)                               |
| 17  | Code action and CodeLens entry points    | Partial            | Code actions ship (`src/services/fix-with-clawai-code-actions.ts`, `review-finding-code-actions.ts`). CodeLens ships but `clawAI.codeLensEnabled` defaults to false.           | [fix-with-clawai](../features/fix-with-clawai.md)                                   |
| 18  | Cron routines and repository triggers    | Partial            | Client cron parsing exists (`src/core/cron-expression.ts`, `scheduled-task-cron.ts`). Repository triggers: no code found.                                                      | [scheduler-routines-cloud-runners](../features/scheduler-routines-cloud-runners.md) |
| 19  | Inline Tab completion                    | Built, not wired   | `src/services/features/inline-completion-feature.ts` is registered, but `clawAI.inlineCompletion.enabled` defaults to false (experimental, own switch, 50 requests a day).     | [inline-completion](../features/inline-completion.md)                               |

Before 1.147.0 the changes record counted items 3, 4, 7, 8, 11 and 13 to 16 as built but unwired. They are wired now: every feature file in `src/services/features/` is imported by `src/services/register-features.ts`.

## 4. December competitor reports (proposals, never approved)

Sources: `docs/parity/competitors-2026-12-claude-codex-cursor.md`, `competitors-2026-12-antigravity-copilot-kiro.md`, `competitors-2026-12-windsurf-cline-others.md`. Each names twelve items to build first. All three say "a proposal: nothing here is approved". Those 36 items are mostly shipped under other names; the shipped ones are below, and each report's "Everything else we do not have" list is **missing** unless it appears here.

| Proposal                                                | Status in the code | Evidence                                                                                 | Page                                                                                                                                                    |
| ------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slash commands, `/interview`                            | Done               | `src/core/interview-command.constants.ts`                                                | [slash-commands](../features/slash-commands.md)                                                                                                         |
| Find, pin, quote, code buttons, bookmarks               | Done               | `clawAI.pinConversation`                                                                 | [chat-navigation](../features/chat-navigation.md)                                                                                                       |
| Suggested next prompt, side question                    | Done               | `src/services/features/next-prompt-feature.ts`                                           | [next-prompt-and-side-question](../features/next-prompt-and-side-question.md)                                                                           |
| Specs (requirements, design, tasks), from an issue      | Done               | `src/core/spec-document.ts`                                                              | [specs](../features/specs.md)                                                                                                                           |
| Private files                                           | Done               | `src/core/private-files.ts`                                                              | [private-files](../features/private-files.md)                                                                                                           |
| Read my terminal and open files                         | Done               | `clawAI.attachTerminalOutput`                                                            | [editor-readers](../features/editor-readers.md)                                                                                                         |
| Debug mode (paused debugger)                            | Done               | `src/services/features/debug-mode-feature.ts`                                            | [debug-mode](../features/debug-mode.md)                                                                                                                 |
| Branch a conversation                                   | Done               | `clawAI.branchConversation`                                                              | [conversation-branch](../features/conversation-branch.md)                                                                                               |
| Rules for certain files                                 | Done               | `src/services/features/scoped-rules-feature.ts`                                          | [scoped-rules](../features/scoped-rules.md)                                                                                                             |
| Import from other agents                                | Done               | `clawAI.importFromOtherAgents`                                                           | [import-from-other-agents](../features/import-from-other-agents.md)                                                                                     |
| Review all changes in one tab                           | Done               | `src/services/features/review-all-changes-feature.ts`                                    | [review-all-changes](../features/review-all-changes.md)                                                                                                 |
| CLI for scripts, interactive CLI, pipe text in          | Done               | `src/headless/`                                                                          | [cli-scripts-and-chat](../features/cli-scripts-and-chat.md)                                                                                             |
| What did I do today (daily report)                      | Done               | `src/core/daily-report.ts`                                                               | [daily-report](../features/daily-report.md)                                                                                                             |
| Commit message, ask from a code comment, improve prompt | Done               | `commit-message-feature.ts`, `comment-requests-feature.ts`, `prompt-improver-feature.ts` | [commit-message](../features/commit-message.md), [comment-requests](../features/comment-requests.md), [prompt-improver](../features/prompt-improver.md) |
| Follow the agent, keep awake                            | Done               | `follow-agent-feature.ts`, `keep-awake-feature.ts`                                       | [follow-agent-and-keep-awake](../features/follow-agent-and-keep-awake.md)                                                                               |
| Check or format after every edit                        | Done               | `src/services/features/after-edit-checks-feature.ts`                                     | [after-edit-checks](../features/after-edit-checks.md)                                                                                                   |
| Explain this symbol, clickable code map                 | Done               | `symbol-explainer-feature.ts`, `code-map-feature.ts`                                     | [explain-symbol-and-code-map](../features/explain-symbol-and-code-map.md)                                                                               |
| Worktrees that are ready to run                         | Done               | `src/services/features/worktree-setup-feature.ts`                                        | [worktrees-ready-to-run](../features/worktrees-ready-to-run.md)                                                                                         |
| Doctor command, queue editing                           | Missing            | No command with "doctor" or "queue" in its name in `package.json`                        | _Unknown - ask the owner and record the answer._                                                                                                        |

Names the reports use for files that do not exist (for example `src/core/agent-ignore.ts`) were proposals; the real file is in the feature page. See [drift](../drift/README.md).

## 5. Retiring the old chat engine (V1)

Source: `docs/plans/2026-11-29-legacy-chat-retirement-checklist.md`, owner decision 2026-11-28: keep V1 working, remove it once Runtime V2 covers research and every chat case. The setting `clawAI.chat.useRuntimeV2` is on by default since 1.153.0 (owner decision 2026-12-25, "move all"). As of 2026-12-23 no case is fully closed.

| Case | What                                         | Status                        |
| ---- | -------------------------------------------- | ----------------------------- |
| 1    | Panel chat send                              | Partial                       |
| 2    | Ask commands                                 | Waits for the backend         |
| 3    | Web research from the composer               | Waits for a decision          |
| 4    | Edit workflow commands                       | Partial                       |
| 5    | Read-only workflow commands                  | Client done, waits for case 1 |
| 6    | Plan mode                                    | Client done                   |
| 7    | A backend without a usable protocol 2.0      | Shown, not enforced           |
| 8    | Two conversations generating at once         | Open                          |
| 9    | Helper calls (advisor, compaction, hand-off) | Decision pending              |
| 10   | The SDK's image reading call                 | Decision pending              |

## 6. Other plans

| Promise                                                                                                            | Source                                                    | Status in the code | Evidence and page                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Desktop computer use in a dedicated container                                                                      | `docs/plans/2026-11-28-desktop-computer-use.md`, ADR 0010 | Built, not wired   | Switch off; see F030 above                                                                                                       |
| JSON schemas for plugin and marketplace files                                                                      | `docs/ROADMAP.md` (older "none exist")                    | Done               | `schemas/clawai-plugin.schema.json` and the other seven in `schemas/`                                                            |
| Read-only SSH, contract checks, file-defined sub-agents                                                            | `docs/changes/2026-12-05-security-and-opt-in-tools.md`    | Done, not run live | [tool-ssh](../features/tool-ssh.md), [tool-contract](../features/tool-contract.md); unit tested, never run against a real server |
| Backend routes of 2026-09-30 (rewind, artifacts, prompt routines, runner credentials, usage breakdown, guardrails) | `docs/ROADMAP.md`                                         | Done, not run live | Mocked-fetch tests only; see [risks](../risks/README.md)                                                                         |
| Signed Marketplace releases, release provenance                                                                    | `docs/ROADMAP.md`, candidate list                         | Missing            | Not found in `scripts/` or the release workflow. _Unknown - ask the owner and record the answer._                                |
| Device authorization from the ClawAI auth service                                                                  | `docs/ROADMAP.md`, candidate list                         | Missing            | Waits for a backend route                                                                                                        |
| Remote and virtual workspace test expansion                                                                        | `docs/ROADMAP.md`, candidate list                         | Missing            | _Unknown - ask the owner and record the answer._                                                                                 |

## Limits

- Statuses come from reading the code and the tests, not from using the editor. "Done" means the code is registered and has a feature page; it does not mean it was checked against a live server. Items checked live are named on their feature pages.
- The December reports said "not found" after a text search; I re-searched a sample only. A row marked missing may exist under another name. Search again before building.
- Backend items depend on the ClawAI platform, whose requirement ledger is outside this repository (`<monorepo>/docs/implementation/self-healing-coding-agent-ledger.md`).

## Owner requests recorded late (audit of 2026-12-24)

| Asked      | Request                                                                                                                    | State                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 2026-09-20 | The agent knows the whole conversation, the user's other chats and account memory, like the web chat                       | Partly: memory is off for new command-line threads; not confirmed complete          |
| 2026-12-23 | Match most features of the leading coding agents (about ten), from public documentation                                    | In progress; see `docs/parity/`                                                     |
| 2026-12-23 | Connect 100+ software platforms: code hosts, trackers, documents, design, diagrams. Entries are data checked at the vendor | The list exists (ADR 0023); sign-in is proven for a few only                        |
| 2026-12-23 | Create every kind of file, image and video                                                                                 | Files built; media depends on the platform's tools                                  |
| 2026-12-24 | A follow-up never gets stuck; the agent unblocks itself and continues                                                      | Fixed in 1.149 and 1.150; a long follow-up test is still to be run on a cheap model |
| 2026-12-24 | Every detail is documented in every repository, with no command typed                                                      | Rule 17, the commit check, and this audit                                           |

## Owner decisions of 2026-12-24 (later the same day)

Each is a requirement, not a proposal. "State" says what the code holds today.

| Decision                                                                                                             | State                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Screen control (desktop computer use) is released, **on by default**, once all 55 misuse tests pass                  | Not released: `DESKTOP_SCREEN_RELEASED` is false. It changes only after all 55 pass. Replaces the earlier "stays off" wording            |
| All chat moves to the new engine (Runtime V2); the old one is removed only after many checks prove that it is unused | Not done. Removal needs that proof first; see section 5 and the [check list](../../plans/2026-11-29-legacy-chat-retirement-checklist.md) |
| Self-healing also prepares fixes. A prepared fix is never pushed before a person has reviewed it                     | Not built in this repository                                                                                                             |
| Cloud sessions, mobile, JetBrains and desktop apps come later                                                        | Not started or partial (F097, F098, F101)                                                                                                |

## Owner decisions of 2026-12-29 and 2026-12-30

| Decision                                                                                  | State at 1.178.0                                                                                                                                                    |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merge Autonomous Scoped into Auto, same limits                                            | Done as a name in the panel; the setting value and the generated matrix keep the old name                                                                           |
| Web search is Automatic by default                                                        | Done                                                                                                                                                                |
| The request helper (a small model works out the request first) is on by default           | Not provable here: the extension has no such setting. It sends the typed words as `clientIntent` when the server accepts them; the helper itself is on the platform |
| File and media creation on by default                                                     | Done                                                                                                                                                                |
| Speed: Fast picks quicker, cheaper models, Thorough stronger ones; never overrides a pick | Done for automatic routing. Not on headless: `--speed THOROUGH` is accepted and does not route                                                                      |
| Bypass still asks before paid media                                                       | Done                                                                                                                                                                |
| Web search does not ask in Auto; Ask and Strict still ask                                 | Done (search only)                                                                                                                                                  |
| Later writes ask only after the web was actually read                                     | Done                                                                                                                                                                |

## Decided or designed, not built (2026-12-30)

None of these is in 1.178.0. They are remainders of the new design and of the regression notes, not promises with a date.

| Item                                                                                                               | What is missing                                                                                             |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Sign-in: one server choice                                                                                         | Released in 1.179.0                                                                                         |
| Model picker: search, reason line, effort, Compare models link                                                     | Released in 1.179.0. Still not designed in: a "picks a model per step" line, a cross on plan-blocked models |
| Restyled Compare, Model team, Browser check and approval cards                                                     | Released in 1.179.0. No "Accept all", no "Open in browser" action exists                                    |
| Sign-in waiting screen, question, plan and goal cards                                                              | Not restyled or compared with the design                                                                    |
| Context breakdown by Files, Rules and skills, System and tools                                                     | The meter knows messages, answers, reserved and free only                                                   |
| Status bar context percent                                                                                         | Not shown                                                                                                   |
| Permissions page: allowed commands and "always ask for" lists                                                      | The extension keeps no such lists                                                                           |
| Usage page: bars and renewal date                                                                                  | The account data read has no renewal date                                                                   |
| Needs you: settled approvals                                                                                       | Answered approvals are not kept                                                                             |
| Agents and runs: finished runs with results and times, scheduled list                                              | Finished runs are not stored                                                                                |
| Plugins and MCP: connected state, tool counts, on/off switches                                                     | Not collected for display                                                                                   |
| History: Yesterday group, archived count                                                                           | Not built                                                                                                   |
| Review findings: per-row Fix, Copy all. Delivered files: size, type, Save as. Specs: Approve and Revise on the row | Not built                                                                                                   |
| Compare, Model team, Browser check as panel pages                                                                  | Not built; they stay chat cards                                                                             |

Open regression findings, as reported by the lead's notes on the build before 1.178.0 and not re-checked here: Compare

- Judge does not judge (cause not proven); model search and names; a raw edit card; Copy at sign-in; Chat mode using
  tools; citations without sources; delete denied when unfocused; writes to `.vscode/settings.json`; usage page; history
  titles; receipts in answers; notifications; theme; language picker; settings grouping; the Runs box over the card; the
  model picker showing Automatic after + (not reproduced).

## Rich answers (owner request, 2026-12-30)

The owner asked for richer answers in the web app and in the agent panel. Rows here are the agent's part.

| Requirement                                                                 | Status in the code | Evidence or what is left                                                                                                                      |
| --------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Real tables in answers                                                      | Done               | `src/core/answer-table.ts`                                                                                                                    |
| Links that can be clicked                                                   | Done               | `src/core/answer-link.ts`, [ADR 0030](../../adr/0030-links-in-answers-are-opened-by-the-host.md)                                              |
| Arabic and mixed text right to left, in finished answers                    | Done               | `src/core/text-direction.ts`, `answer-direction.ts`                                                                                           |
| The same while the answer is still streaming, and in the prompt bubble      | Missing            | Both follow the first letter (`dir="auto"`)                                                                                                   |
| Sources and file cards under saved answers                                  | Done               | `src/core/answer-attachments.ts`; not for `deliveredFileIds`; signed-in real-editor run: [QA 1.187.0](../../qa/2026-12-30-release-1.187.0.md) |
| Thinking seconds, and audio files in the composer                           | Missing            | Left to the streaming and attachment work                                                                                                     |
| Charts from a ```chart block                                                | Done               | `src/core/answer-chart.ts`                                                                                                                    |
| Images and video inside an answer, image search, question sets, two replies | Missing            | Need the server block contract                                                                                                                |

## Where the code and tests are

`package.json`, `src/services/register-features.ts`, `src/services/features/`, `schemas/`, `tests/unit/` (feature tests named like the feature), `docs/parity/SURFACE_INVENTORY.md`.

Review when: a release adds or removes a command, setting, view or feature file; a parity row changes state; a competitor report item is approved or built.

Last verified 2026-12-24.
