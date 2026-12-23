# Checks and formatting after every edit

> After the agent edits a file, it is told which errors its edit added, and (only if you turn it on) the file is formatted with your own formatter in the same undo step.

## Business why

- A model that edits without feedback leaves broken code that the user finds later. Giving it the new errors at once turns a failed edit into one more repair step, which saves the user's time and the tokens of a second request.
- Formatting after the edit keeps diffs free of style noise, so review is shorter.
- _Unknown - ask the owner and record the answer._ (No document gives the commercial target for these two features.)

## Product why

- Problem: the agent could read problems or run `code.gates` only if it chose to. Nothing told it automatically that its own edit broke the build.
- Users: anyone who lets the agent change code, in the panel or through the Runtime V2 file tools.
- Acceptance criteria (from `docs/parity/competitors-2026-12-windsurf-cline-others.md`, items 6 and 7):
  - Errors that were there before the edit are never blamed on it.
  - A language server that is slow reports "not checked", never "clean".
  - At most 3 repair rounds per file per run; then it stops and the panel tells you which files still have new errors.
  - No formatter, or a formatter that fails or is slow, leaves the edit as written.
  - Undo restores the exact original in one step.
  - The agent is told that the formatter changed the files, so it reads them again before patching.

## Before and after

- Before: an edit result said only that the file was written.
- After: the edit result also carries the new errors (at most 20, each message cut to 300 characters, fenced and marked as data), or one line saying no new errors, not checked, or stopped.

## How it works

- Both edit paths are covered: the safe edit service (`src/services/safe-edit-service.ts`) and the Runtime V2 file transaction service (`src/services/file-transaction-service.ts`). Notebook files (`.ipynb`) are skipped by both.
- Before the write the problems of each file are read; a file the edit creates starts with none. After the write the service waits for the editor to stop reporting (600 ms of quiet, at most 4 s) and keeps only errors that were not there before. An error that only moved to another line is recognized by its line text.
- The ledger (`src/core/after-edit-ledger.ts`) compares with the state at the start of the run, not with the previous edit, so the errors of a first edit are repaired and not forgiven by the second.
- Formatting asks VS Code for the edits of the user's own formatter (`vscode.executeFormatDocumentProvider`) and applies them itself, only when the document still holds the text the agent wrote. The stored before-state is not touched, so one undo restores the original and the hashes are the final ones. A change of line endings is refused so undo stays exact.
- Settings (machine scope, so only your own settings count and a repository value is ignored; listed in [settings-reference](settings-reference.md)): `clawAI.afterEdit.checkProblems` (default `true`, read-only) and `clawAI.afterEdit.format` (default `false`). There is no command; the feature runs after every edit.
- Key files: `src/services/features/after-edit-checks-feature.ts`, `src/services/after-edit-service.ts`, `src/core/after-edit-checks.ts`, `src/core/after-edit-ledger.ts`, `src/infrastructure/vscode-editor-problems.ts`, `src/infrastructure/vscode-document-formatter.ts`.

## How it fails

- Nothing here can fail an edit that is already on disk; every error becomes "not checked" or "not formatted".
- A formatter that takes more than 3 s, returns more than 10,000 edits, answers after the user typed, or changes line endings is skipped. All files of one edit share a 10 s budget.
- A file larger than 1 MiB is neither opened in the background, checked nor formatted.
- A kind of file that no language server reports on is waited for twice, then no more.

## Security

- Problem text comes from tools and files in the repository, so it is untrusted: it is quoted as data, bounded, and can never widen what the agent may do.
- Formatting works only in a trusted workspace and only with a formatter the user installed in VS Code. No program is started and no formatter name is read from the repository.
- Both settings are read from the user's own settings; `clawAI.afterEdit.*` is listed under `restrictedConfigurations` in `package.json`, so an untrusted workspace cannot change them.
- No money amount is computed or shown.

## Limits and tests

- Limits are invariants in `src/core/after-edit-checks.constants.ts`, `src/services/after-edit-service.constants.ts` and `src/infrastructure/after-edit.constants.ts`: 3 repair rounds, 20 files and 20 runs tracked, 20 reported problems of 300 characters, 600 ms quiet, 4 s wait, 3 s per formatter, 10 s per edit, 10,000 formatter edits, 1 MiB, 500 problems read per file.
- Tests in `tests/unit/`: `after-edit-checks.test.ts`, `after-edit-service.test.ts`, `after-edit-checks-feature.test.ts`, `file-transaction-aftercare.test.ts`, `safe-edit-aftercare.test.ts`, `after-edit-command.real-process.test.ts`.

## Not verified

- Unit tests cover the checks, ledger, service, both aftercare adapters and the two VS Code adapters with fakes. Not run: a real language server or a real formatter (Prettier, Black, gofmt) in a real editor, and the panel notice after 3 rounds. The editor lane needs a visible editor host, which was not allowed.
- Not built: the opt-in user-chosen check command from item 6 of the parity page (a test command runs repository code and needs its own approval design).

## Review when

- `clawAI.afterEdit.checkProblems` or `clawAI.afterEdit.format` is renamed or changes its default.
- A limit constant in `src/core/after-edit-checks.constants.ts` or `src/infrastructure/after-edit.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
