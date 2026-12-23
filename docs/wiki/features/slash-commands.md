# Slash commands

> Type `/` in the message box and pick a ready-made command: ten everyday tasks written by us (`/verify`,
> `/debug`, `/interview` and more), plus keyboard shortcuts for the panel (`/compact`, `/model`, `/undo` and more).
> The same task commands work in the command line.

## Why

- **Business:** rival agents ship a short list of built-in commands and people learn them in a day. Without them
  every user has to write the same prompts again, and the good habits (check before you say it works, ask before
  you build) depend on who is typing.
- **Product:** a person can drive the whole panel from the keyboard, and start the common tasks with a word
  instead of a paragraph.
- **Technical:** the mechanism already existed (`SkillCatalogService`, `/security-review`). This adds the commands
  as data in `src/core/built-in-task-skills.constants.ts`, not a new engine, so a command is a prompt that goes
  through the normal agent, tools, approvals and policy.

## The commands

Task commands (a prompt for the agent; what you type after the name is added to it):

| Command            | What it does                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `/verify`          | Runs the narrowest real checks on the pending change and answers works, does not work or not proven. Edits nothing. |
| `/simplify`        | Makes the changed code simpler with the same behaviour.                                                             |
| `/explain-changes` | Explains a change in plain words and lists what a reviewer should look at. Edits nothing.                           |
| `/init`            | Writes or refreshes the project guide an agent reads first (`AGENTS.md`).                                           |
| `/interview`       | Asks a short round of real questions, then writes the agreed request. Edits nothing.                                |
| `/fix-tests`       | Finds why tests fail and fixes the cause; never skips or loosens a test.                                            |
| `/write-tests`     | Writes tests in the style of the neighbouring ones.                                                                 |
| `/document`        | Brings the documentation in line with the code.                                                                     |
| `/debug`           | Finds the cause with evidence, then fixes it and adds a test.                                                       |
| `/release-notes`   | Writes release notes from the commits since the last release; publishes nothing.                                    |
| `/security-review` | Already shipped before this change.                                                                                 |

Panel commands (run by the editor, never sent to a model): `/clear`, `/compact`, `/connect`, `/export`,
`/model`, `/plan`, `/review`, `/today` (the daily report, see [daily report](daily-report.md)), `/undo`, `/usage`.
A panel command runs only when it is alone in the box; with text after it, the message is sent as typed.

The list in the box offers at most 300 commands, each description cut to 160 characters
(`src/services/slash-command-offers.constants.ts`). Skills you or a repository add show up in the same list; the format is in
[the .clawai folder spec](../../CLAWAI_FOLDER_SPEC.md). Panel commands run the editor commands `clawAI.openChat`,
`clawAI.compactConversation`, `clawAI.connect`, `clawAI.exportTranscript`, `clawAI.selectModel`, `clawAI.generatePlan`,
`clawAI.reviewMyChanges`, `clawAI.showDailyReport`, `clawAI.undoLastEdit` and `clawAI.showUsage`, in the order of the names above
(the table is `src/core/panel-commands.constants.ts`).

## `/interview`

1. Typing it turns Plan mode on first. Plan mode is enforced by the tool policy on every call, so "no edits before
   the questions are answered" is a guard and not just a request in the prompt.
2. The agent reads the code first, then asks one question at a time (three to six, never more than eight) with two
   to four options each, the best one first.
3. It stops when you say so, lists what is still open as an assumption, and writes the request under Goal, In scope,
   Out of scope, Decisions, Assumptions and Done when.
4. It starts nothing. You correct the summary, set Agent back to Auto and reply "go ahead".

If Plan mode cannot be turned on, the message is not sent.

## Before and after

- Before: only `/security-review` existed, panel actions needed the command palette, and a repository skill with
  the name of a built-in command silently replaced it.
- After: the commands above; the list in the message box describes each one; the command line expands the task
  commands too (`clawai -p "/verify the login page"`).

## Repository skills cannot replace a built-in

A skill file in a repository (`<workspace>/.clawai/skills/verify.md`) used to win over a built-in command of the same name.
Opening a folder is not agreeing to a new meaning for a command you already know, so now it is offered as
`repo-verify` (or `repo-verify-2` if that is taken). It stays visible in the list. A skill in your own profile
may still replace a built-in, because you wrote or installed it.

## How it fails

- Unknown `/names` are sent as ordinary text, so a message that starts with a path still sends.
- In the command line, a panel command or `/interview` is refused before any request, with a clear message.
- A malformed message from the panel, or a name that is not in the fixed table, runs nothing.

## Security

- Panel commands come from a fixed table in the extension; nothing a file, a plugin or a model says can add one.
  The table leaves out every command that changes what the agent is allowed to do.
- The command line reads no skill files, so a repository cannot change what `/verify` means there.
- The task prompts say what not to do (never skip a test, never write a secret, say only what you saw), but the
  real limits are the normal approvals and policy, which they cannot bypass.

## Not verified

- No live run in an editor or a browser; the composer list and the Enter handling are covered by unit tests of the
  host side and not by a real panel.
- The prompts were not tried against real models, so how well each one is followed is unmeasured.

## Where the code and tests are

- Prompts: `src/core/built-in-task-skills.constants.ts`, `src/core/built-in-skills.constants.ts` (`/security-review`),
  `src/core/interview-command.constants.ts`.
- Panel side: `src/core/panel-commands.constants.ts`, `src/services/features/slash-commands-feature.ts`,
  `src/services/slash-command-offers.ts`, `src/services/skill-catalog-service.ts`, `src/services/interview-plan-mode.ts`.
- Command line: `src/headless/headless-slash-commands.ts`.
- Tests in `tests/unit/`: `built-in-task-skills.test.ts`, `panel-commands.test.ts`, `slash-commands-feature.test.ts`,
  `skill-catalog-service.test.ts`, `headless-slash-commands.test.ts`, `interview-plan-mode.test.ts`,
  `built-in-skill-l10n.test.ts` and `mention-suggestion-service.test.ts`.

## Review when

- A task prompt or a panel command is added, renamed or removed.
- `src/services/skill-catalog-service.ts` changes how a repository skill meets a built-in name.

Last verified: 2026-12-24 against version 1.148.0.
