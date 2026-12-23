# Review all changes in one tab

> After a run, one command shows every file the agent edited in one scrollable diff, most important first.

## Why

- Business: people accept agent work faster when they can check it; two competitors offer this
  (`../../parity/competitors-2026-12-windsurf-cline-others.md`, item 5).
- Product: a run that edits 12 files used to mean opening 12 diffs, with the lock file as likely to come first as the code.
- Technical: Runtime V2 edits had no list of changes at all. Now both edit paths announce what they wrote.

## Before and after

- Before: one diff at a time, or the Git view, which mixes the agent's edits with your own uncommitted work.
- After: **ClawAI: Review All Changes of the Last Run**, or the button in the notice at the end of a run. Then
  **Undo changes…** takes back one file or all of them.

## How it works

1. `FileTransactionService.onDidApply` (Runtime V2) and `SafeEditService.onDidApply` (edit plans) report each write.
2. `src/services/run-change-recorder.ts` keeps, for each file, its content before the agent's first edit and after its
   last one. The list starts again with the next run that changes a file.
3. `src/core/change-order.ts` sorts: source, tests, config, docs, generated, lock files. Inside a kind the larger change
   comes first, then the path.
4. VS Code's own `vscode.changes` editor shows them. "Before" is the recorded content, never Git HEAD.
5. Undo is an ordinary file transaction, checked against the hash of each file.

- New files have no left side, deleted files no right side, and a rename made by the file tool is one entry.
- If you edited a file between two agent edits, it appears once for each stretch, so your lines are not shown as the agent's.
- If you edited it afterwards, the diff shows what the agent wrote, not your version, and the notice names the file.
- Setting: `clawAI.reviewAllChanges.notice` (user settings only, on by default).

## How it fails

- A file edited outside ClawAI since the agent wrote it is not undone. "All files" skips it and names it first.
- A file that changes in the last moment stops the undo of its folder; nothing in that folder is written.
- Undo is refused while a request is running.
- Named, not opened: binary files, files over 1 MB, and anything past 300 diffs. Contents over 8 MB a file or 64 MB
  together are not kept, so such an edit or deletion cannot be undone here.

## Security

- Reading and showing only; undo goes through the same trust, path and hash checks as every edit.
- Contents stay in memory, which follows zero data retention, and go away when the window closes, the folders change or
  another account signs in.
- File names in notices cannot become links. Nothing works in an untrusted workspace.

## Not covered

- Files changed by a command the agent ran (a formatter, a generator, `npm install`): they do not pass the edit paths.
- Work in a worktree outside the open workspace.
- Two requests at the same time share one list.
- An edit plan that moves a file shows as one deleted and one new file.

## Not verified

- No test, type check or lint was run when this was written, and it was not opened in a real VS Code window.

Tests: `tests/unit/change-order.test.ts`, `change-order-review.test.ts`, `review-all-changes-feature.test.ts`,
`applied-feed.test.ts`.
