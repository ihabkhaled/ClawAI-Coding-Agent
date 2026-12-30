# Ask less, safer search, a Speed choice that works

Releases 1.172.0 to 1.177.0, 2026-12-29. Requested by the owner. Written down 2026-12-30. Decisions:
[ADR 0027](../adr/0027-approvals-ask-less-and-paid-media-always-asks.md).

## Why

- Product: too many cards, held-back modes that did not say why, reopened chats that read wrong, and a Speed choice
  that did not change the model.
- Security: search and glob could name a file that `read` would refuse.

## Behaviour

- Ask mode runs plain workspace reads; "Allow for this run" covers ordinary file writes; every mode change is logged.
- Search and glob drop links that leave the folder, built-in secret files and files a written deny rule names.
- Speed is Standard, Fast, Thorough. With automatic routing, Fast asks for `LOW_LATENCY` and Thorough for
  `HIGH_REASONING`; a picked model or router mode is never changed (`src/core/speed-mode.ts`).
- A run started in Plan stays read-only; turning a looser mode off applies to a running run; approval cards, undo,
  Esc, the + button, hidden rows and reopened chats follow their own tab and run (the changelog, 1.175.0 to 1.177.0).
- An answer with backtick fences stays readable; the approval card stays under the + menu.

## Before and after

Before: search answered from the whole folder. After: it answers only with files the agent may open.

## Tests

`plain-read-approval`, `approval-for-run`, `search-path-rules`, `vscode-filesystem-private-files`, `speed-mode`,
`approval-owner-tab`, `chat-history-message` (all in `tests/unit/`).

## Not verified

No run in a real editor is recorded.
