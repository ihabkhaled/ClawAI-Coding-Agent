# Fix with ClawAI

> A problem or a failed test starts an agent run with the message, file and lines already filled in.

## Why

- Business: the most common reason to open an assistant is an error on the screen. One click from the error to a run makes the paid product useful at that moment.
- Product: before, the user had to copy the error, open the chat and say which file it was about.
- Technical: every entry point builds one `FixRunRequest` and ends in one function, `openFixRun`, so approvals, limits and tests exist once.

## Before and after

- Before (2026-12-05): the pure modules and the quick fix class existed and nothing called them.
- After (2026-12-23), four entry points:
  - **Fix with ClawAI** in the quick fix menu of any problem in the selected folder (`src/services/fix-with-clawai-code-actions.ts`). The command palette entry for the same action is **Fix Problem** (`clawAI.fixDiagnostic`).
  - **Fix Failed Test with ClawAI** (`clawAI.fixFailedTest`) on a failure message in the Testing view (`testing/message/context`).
  - **Fix Last Terminal Failure with ClawAI** (`clawAI.fixTerminalFailure`) in the terminal menu and the command palette.
  - **Fix Selected Output with ClawAI** (`clawAI.fixSelectedOutput`) on text selected in an output channel, and in the command palette.
- Other features can start a fix run: build the request with `buildFixRunRequest`, then call `openFixRun(host, request)`.

## How it works

- `src/core/fix-with-clawai.ts` checks the path and quotes the text; `src/core/failure-location.ts` finds file names in printed output.
- `src/services/fix-with-clawai-inputs.ts` checks what VS Code or the output handed over; `src/services/open-fix-run.ts` shows the file and starts the run.
- VS Code has no API that reads selected text in a terminal, so the terminal entry point uses the last command and needs shell integration.

## How it fails

- Untrusted workspace: the actions are hidden, and the commands refuse.
- A file outside the selected folder, a credential file or a missing file: refused with a message, and no run starts.
- Output that names no file of the folder: a message says so.

## Security

- The problem text is untrusted. It is cut to 4,000 characters (`FIX_WITH_CLAWAI_MESSAGE_LIMIT`), secrets are masked, invisible characters are shown, and every line is quoted under a header that says it is data.
- The run attaches no context. Other context modes attach files named as `path:line` or `@file` in a prompt, which would let an error message choose the files that are sent.
- A path in the output is checked against the workspace before the disk is touched, so a network path is never contacted.
- The run uses the user's own permission mode. Nothing is approved in advance.

## The model helper

`src/services/model-helper.ts` (`host.models.ask`) asks one model one question for other features. Each call uses its own archived thread, at most 100,000 characters (`MODEL_HELPER_PROMPT_LIMIT`, longer is refused, never cut) and 5 minutes (`MODEL_HELPER_TIMEOUT_MS`). Stopping it also stops the server. It refuses when signed out. Under zero data retention it works like chat does: the request carries the retention header and the thread gets a neutral title.

## Not verified

- Tests exist, but they were not re-run for this page.
- The Testing view, terminal and output menus were not tried in a real editor.

## How to use it

- Hover a problem and pick **Fix with ClawAI**, or run one of the commands above. There is no setting for this feature: it uses your permission mode and your plan allowance like any run.
- Every command and setting is listed in the [commands reference](commands-reference.md) and [settings reference](settings-reference.md).

## Where the code and tests are

- Code: `src/core/fix-with-clawai.ts`, `src/core/failure-location.ts`, `src/services/fix-with-clawai-inputs.ts`, `src/services/fix-with-clawai-code-actions.ts`, `src/services/open-fix-run.ts`, `src/services/model-helper.ts`.
- Tests (in `tests/unit/`): `fix-with-clawai.test.ts`, `fix-with-clawai-command.test.ts`, `fix-with-clawai-code-actions.test.ts`, `fix-with-clawai-feature.test.ts`, `failure-location.test.ts`, `open-fix-run.test.ts`, `model-helper.test.ts`.

## Review when

- A command of this feature is added, renamed or moves to another menu, or a limit in `src/core/fix-with-clawai.constants.ts` or `src/services/model-helper.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
