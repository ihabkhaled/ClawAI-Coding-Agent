# Fix with ClawAI

> A problem or a failed test starts an agent run with the message, file and lines already filled in.

## Why

- Business: the most common reason to open an assistant is an error on the screen. One click from the error to a run makes the paid product useful at that moment.
- Product: before, the user had to copy the error, open the chat and say which file it was about.
- Technical: every entry point builds one `FixRunRequest` and ends in one function, `openFixRun`, so approvals, limits and tests exist once.

## Before and after

- Before (2026-12-05): the pure modules and the quick fix class existed and nothing called them.
- After (2026-12-23), four entry points:
  - **Fix with ClawAI** in the quick fix menu of any problem in the selected folder.
  - **Fix Failed Test with ClawAI** on a failure message in the Testing view (`testing/message/context`).
  - **Fix Last Terminal Failure with ClawAI** in the terminal menu and the command palette.
  - **Fix Selected Output with ClawAI** on text selected in an output channel, and in the command palette.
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

- The problem text is untrusted. It is cut to 4,000 characters, secrets are masked, invisible characters are shown, and every line is quoted under a header that says it is data.
- The run attaches no context. Other context modes attach files named as `path:line` or `@file` in a prompt, which would let an error message choose the files that are sent.
- A path in the output is checked against the workspace before the disk is touched, so a network path is never contacted.
- The run uses the user's own permission mode. Nothing is approved in advance.

## The model helper

`src/services/model-helper.ts` (`host.models.ask`) asks one model one question for other features. Each call uses its own archived thread, at most 100,000 characters and 5 minutes. Stopping it also stops the server. It refuses when signed out. Under zero data retention it works like chat does: the request carries the retention header and the thread gets a neutral title.

## Not verified

- No test, type check or live run was done when this was written.
- The Testing view, terminal and output menus were not tried in a real editor.
