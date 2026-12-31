# 2026-12-31: Gaps found testing effort, big files, Bypass, Enter and blank answers

Asked by: the owner (test round on 1.192.0 with fake models). Version: 1.193.0.

## Before

- Bypass ran some deleting commands without asking (PowerShell options before `-Command`, `npm exec rimraf`, several
  git, container and cloud forms, removing a worktree, an MCP delete tool).
- Command line and SDK sub-agents, image reading and media creation dropped the picked model effort; `runAgent`
  passed the live preview on.
- A rate limited piece of a large upload ignored the server's delay.
- Composing Enter could send; Shift+Enter accepted a file suggestion; Enter did nothing in a question's text box.
- A blank answer showed an empty card.

## After

Each of the above is fixed, with tests.

## Why

Bypass promises to ask before destructive actions; a pick the person paid attention to must reach every request.

## Limits

- Destructive detection reads text. Script files and variables pass unseen.
- Still open, needs the owner: a run that completes with no words and no tool call counts as a success in the SDK and in
  sub-agents. About 36 existing tests rely on it.
- Still open, on the server: a large upload whose final step times out can leave the file stored.

## Tests

`bypass-destructive-gaps.test.ts`, `blank-answer.test.ts`, `enter-sends.e2e.ts`. Fake models only.
