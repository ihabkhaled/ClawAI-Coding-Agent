# Specs: requirements, design, tasks

> Start from a few words or a GitHub issue. ClawAI writes requirements, then design, then a task list, one file at a time. You edit and approve each before the next, then the tasks run one by one.

## Why

- Business: big requests fail when the agent starts coding from a guess. Agreeing on what and how first makes the later work smaller, cheaper and easier to review.
- Product: item 5 of the [Antigravity, Copilot and Kiro report](../../parity/competitors-2026-12-antigravity-copilot-kiro.md) (Kiro's specs). "Write a spec from this issue" is the second half of the same item. A tiny request must work: ClawAI chooses sensible defaults and writes each one down as an "Assumption:" line you can correct.
- Technical: the files are plain Markdown in the repository, so they can be reviewed in a pull request. Approval is not in the files.

## Before and after

- Before: one prompt went straight to code. A plan could be commented on ([plan comments](plan-comments.md)) but there was no durable, staged document.
- After: `<workspace>/.clawai/specs/<name>/requirements.md`, `design.md` and `tasks.md`, a Specs view, and commands for each step.

## How it works

1. **New Spec** (`clawAI.newSpec`): type the idea in a few words. Or **New Spec from a GitHub Issue** (`clawAI.newSpecFromIssue`): pick an open issue, read its exact text and author in an editor tab, and agree.
2. ClawAI writes `requirements.md` in a read-only run (Plan mode is enforced on every tool call). The file is saved through the normal edit review, so every write still asks.
3. **Spec: Next Step** (`clawAI.nextSpecStep`) reads the file with you and offers **Spec: Approve This File** (`clawAI.approveSpecStep`) or **Spec: Ask for Changes** (`clawAI.reviseSpecStep`). Approval is the SHA-256 of the exact text you were shown. Edit by hand first if you like.
4. After approval, **Next step** writes `design.md` from the approved requirements, then `tasks.md` from the approved design.
5. Tasks: **Spec: Run Next Task** (`clawAI.runSpecTask`) or **Spec: Run All Open Tasks** (`clawAI.runAllSpecTasks`). Each task is an ordinary agent run with the approvals you already have. It does not run in Plan mode.
6. A task is ticked only by the editor, and only after every command check passed, or you confirmed a check no command can run. The file says which, in a `Done:` line. A tick written by the model is removed. **Spec: Mark Task as Done** (`clawAI.confirmSpecTask`) lets you tick by hand; the file then says "without a passing check".
7. Change a requirement later and design and tasks show "Out of date" until you write them again and approve them again.

A task in `tasks.md` looks like this:

```
- [ ] 1. Add the setting
  - Details: src/settings.ts
  - Requirements: 1.1
  - Check: `npm test`
```

A check in backquotes is a command (one program, no pipes, `&&` or redirects). Anything else is a sentence you judge.

Code: `src/core/spec-document.ts` (names, approval, states), `spec-tasks.ts` (check-box list, ticks), `spec-prompts.ts`, `spec-issue.ts`; `src/services/spec-service.ts` (the steps), `spec-commands.ts` (what you are asked), `spec-files.ts`, `spec-approvals.ts`, `spec-agent.ts`, `spec-issue-source.ts`, `spec-messages.ts`; `src/views/specs-view.ts`; `src/services/features/specifications-feature.ts`. The approval and plan-lock parts are reused from [plan comments](plan-comments.md).

Also `clawAI.openSpecFile` (Spec: Open File) and `clawAI.refreshSpecs` (Specs: Refresh). The Specs view (`clawAI.specs`) shows only in a trusted workspace. There is no setting for this feature.

Limits (`src/core/spec-document.constants.ts`): one file up to 20,000 characters; an idea up to 8,000. A spec folder name is the first words of the idea, at most 48 characters, lower case.

## How it fails

- No workspace folder, or an untrusted workspace: nothing starts.
- The model answers with a question and no file: the answer stays in the conversation and nothing is saved.
- The file is too long, or the task list has no tasks: nothing is saved.
- Plan mode cannot be switched on: nothing is written. If your earlier mode cannot come back, ClawAI says it stays in Plan mode.
- A check fails: the task stays open and the next attempt is told what the check printed.
- A spec file changes during a task: the task is not ticked.
- You edit the tick while saving it: the task list must be approved again.
- Only one step runs at a time. `gh` missing or signed out: the issue cannot be read, and the message says so.

## Security

- Spec files are repository content. They never decide their own approval: it lives in the user's own workspace state as a hash. A cloned spec starts as a draft.
- Spec text is quoted to the model as data in blocks with a random name. Issue text is also untrusted: invisible characters and HTML comments become visible markers, and you must agree after reading it.
- Nothing in a spec can widen permissions. Task runs use the normal tool policy and approvals. Command checks run through the goal-check runner, with no shell.
- Issues are read through the pull request tool's read-only `issues` operation. No new setting, no new reach.
- Writes to `.clawai/` go through the edit review, as for any protected path.

## Tests

- `tests/unit/spec-document.test.ts`, `spec-service.test.ts`, `spec-approvals.test.ts`, `spec-agent-draft.test.ts`, `specifications-feature.test.ts`.

## Not verified

- Unit tests (document rules, task parsing, the service with fake ports, approvals, command registration) were run. The command flow was not tried in a real VS Code window, and no live model or real `gh` was used.
- Tab behaviour is unproven: each spec opens one conversation tab, and the first step may open a second tab.
- The Specs view and its title buttons are declared in the merged manifest and have not been seen on screen.

## Review when

- A `clawAI.*Spec*` command, the Specs view, the three file names or a limit in `src/core/spec-document.constants.ts` changes.
- The way a task is ticked (`src/core/spec-tasks.ts`) changes.

Last verified: 2026-12-24 against version 1.148.0.
