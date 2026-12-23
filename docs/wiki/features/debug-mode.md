# Debug mode

> Describe a bug. The agent lists possible causes, adds a few temporary log lines, you make the bug happen, it reads what was printed and fixes the cause the evidence proves. Our code, not the model, makes sure every temporary line is gone afterwards.

## Why

- Business: a wrong guess at a fix costs a run and the user's trust. Evidence makes the first fix likelier to be the right one.
- Product: debugging is the most common reason to open the agent. A model that guesses leaves half-fixes; one that measures does not. The idea is public (see the [claude-codex-cursor competitor study](../../parity/competitors-2026-12-claude-codex-cursor.md), item G18); the code and wording are ours.
- Technical: it is an ordinary agent run in one conversation, driven by the same runner as goal mode. Every edit and command still goes through the normal approvals, protected files and undo.

## Before and after

- Before: the user asked the agent to fix a bug and it changed code on a guess. Any log lines it added for itself stayed in the files.
- After: "Start Debug Mode" (`clawAI.startDebugMode`) asks what goes wrong and who reproduces it (you, or the agent running the failing test or command, which asks for approval as usual). A status-bar item shows where the session stands, and "Debug Mode Actions" (`clawAI.debugModeActions`) opens the choices. No setting belongs to it; commands are listed in [commands-reference](commands-reference.md).

## How it works

1. A unique tag is made for the session (`CLAW_DEBUG_` plus 12 hex characters) and saved in the workspace state before anything can be written.
2. Turn one: the agent reads the code, lists three to five causes, and adds log lines that contain the tag. The prompt limits them: one statement, alone on a line, never wrapping a user line, no secrets, no port, no new file or dependency.
3. If you reproduce it: the agent stops. You make the bug happen and choose "I reproduced it", then pick where the output is (last terminal command, copied text, or "nothing was printed"). Only the tagged lines are sent, with secrets masked and every line quoted as data.
4. If the agent reproduces it: it runs the failing command in the same turn.
5. Turn two: it compares the evidence with each cause, fixes only the proven one, and removes its tagged lines.
6. After every turn, and when the run fails, is stopped, or the window was reloaded mid-session, the editor searches the workspace for the tag. Nothing is believed from the model's own report.
   - None found and every file was readable: the record is cleared and the session ends.
   - Some found: a notice lists them. **Remove temporary lines** deletes the safe ones through the reviewed edit path (diff, approval, undo). **Show temporary lines** opens each one.
   - A line is "safe" only when it is a plain log statement with no real call inside it, long enough to be ordinary, and the lines around it still mean the same without it (for example, it is not the only statement under an `if` or a Python block). Anything else is left for you, and the notice says why.
   - **Keep the lines and finish** is the user's own choice and the only other way the record is cleared.

- Files: `src/services/features/debug-mode-feature.ts`, `src/services/debug-mode-session.ts` (the guarantee), `src/services/debug-mode-files.ts` (search and removal), `src/services/debug-mode-notices.ts`, `src/services/debug-mode-input.ts`, `src/services/debug-mode.constants.ts` (limits), `src/core/debug-probes.ts` (finding and removing lines), `src/core/debug-mode-prompt.ts`.
- Tests in `tests/unit/`: `debug-mode-feature.test.ts`, `debug-mode-session.test.ts`, `debug-mode-files.test.ts`, `debug-mode-notices.test.ts`, `debug-probes.test.ts`.

## How it fails

- The record cannot be saved: nothing starts.
- The model leaves a line, or fails before cleaning up: the search finds it and the notice appears.
- A file could not be read, or more than 50,000 files exist (`DEBUG_SCAN_FILE_LIMIT`): the search says it is not complete and never claims "clean".
- A reload or crash: the next window searches for the saved tag before anything else. It does not continue the conversation; "I reproduced it" is only offered while the conversation is held.
- Unsaved editor changes: the clean buffer is reported as "save the file to finish"; the user's unsaved work is never saved for them.
- Any edit the user declines in the diff leaves those lines in place and listed.

## Security

- Needs a trusted workspace, a selected folder, the agent runtime and a mode other than Plan.
- Output you copy or print is untrusted: only tagged lines are used, masked for secrets, quoted, and the prompt calls them data. The clipboard is read only after you choose "Text I copied".
- Removal changes only lines that carry the exact tag and pass the safety test, and only inside the selected folder, through `SafeEditService`.
- No new setting and no new reach: it adds no network port, and file or command access is the agent's ordinary, approved access.

## Not verified

- No real editor run: the unit tests use a fake `vscode`. The status bar, the notices and the diff approval need a Playwright or manual pass.
- Languages: the log-statement test knows JavaScript, TypeScript, Python, shell, PHP, Ruby, Go, Rust, Java, C and C++ forms. A different language's log line is simply "needs you".
- A model can still print a secret in a log value despite the prompt; masking applies to what is sent back, not to what the program prints in your terminal.

## Review when

- `clawAI.startDebugMode` or `clawAI.debugModeActions` is renamed, or a limit in `src/services/debug-mode.constants.ts` changes.
- The tag format (`CLAW_DEBUG_` plus 12 hex characters) or the list of languages in `src/core/debug-probes.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
