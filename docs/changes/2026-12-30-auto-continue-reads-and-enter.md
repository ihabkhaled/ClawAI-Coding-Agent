# The agent carries on with open tasks, reads forgive extra fields, and Enter sends

30 December 2026, released in 1.184.0. Asked for by the owner. The code was written by the ClawAI Coding Agent.

## Before

- A run that said it was done while its own task list still had work stopped there, and the user typed "continue".
- A read, a file listing or a task list with one extra or misspelled field failed as a whole.
- Ctrl+Enter sent the message.

## After

- The agent starts a new run on the same thread while tasks are open, up to `clawAI.agent.autoContinueMax` times
  (default 10, 0 turns it off, user setting only). Not in Plan mode, not after a refusal or a stop, not for a request
  with its own limits, and only when the last run did a successful step.
- `read`, `stat`, `list` and `glob` drop unknown fields. Task lists are repaired (status spellings, missing ids, two
  tasks in progress) before the strict schema. Every write and delete stays strict.
- Enter sends; Shift+Enter or Ctrl+Enter (Cmd+Enter) adds a line.

- `workspace.planning` accepts `tasks`. Its input schema lacked the field, so every `set-tasks` call was refused with
  `$.tasks is not allowed` and no task list could be saved. Found by the real-editor trial for this release.
- A task list with nothing in progress returned `current: undefined`, which the runtime refused as invalid output.
  The key is now left out. Found by the same trial.
- Only fields the tool knows are dropped; a field no file operation has is still refused.

## Why

- Business and product: the owner wants work finished without being asked to type "continue", and a chat box that
  behaves like other chat boxes. A call must not fail over spelling.
- Technical: the continuation reuses the step-budget path, so it has the same stops. Reads are harmless to relax; a
  dropped field on a write could change what is written, so writes are not relaxed.
- Alternatives: _Unknown - ask the owner and record the answer._

## Tests

`tests/unit/runtime-budget-continuation.tasks.test.ts`, `auto-continue-setting.test.ts`,
`agent-task-normalize.test.ts`, `vscode-filesystem-tool-executor-bounds.test.ts`,
`tests/playwright/composer.e2e.ts`. Gate results: [QA record](../qa/2026-12-30-four-fixes.md).
