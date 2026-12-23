# Look at the editor: open files, terminal, paused debugger

> The agent can read what you have open, selected, printed and paused. It only reads. Terminal and debugger reads ask you every time.

## Why

- Business: items "Read my terminal and open files" in [the Claude, Codex and Cursor comparison](../../parity/competitors-2026-12-claude-codex-cursor.md) and "Attach the paused debugger" in [the Antigravity, Copilot and Kiro comparison](../../parity/competitors-2026-12-antigravity-copilot-kiro.md). Rival editors already do this.
- Product: users paste a stack trace or a failing command by hand. The editor already has it.
- Technical: the diagnostics module, the terminal capture of `clawAI.attachTerminalOutput` and the redactor existed. The debugger reader and the tool are new.

## Before and after

- Before: the agent knew only the files it opened itself. A user copied terminal text or variable values into the box.
- After: a read-only tool `workspace.editor` (off by default) with five operations, and an **Attach from the editor** button in the message box.

| Operation      | Returns                                                                | Asks                   |
| -------------- | ---------------------------------------------------------------------- | ---------------------- |
| `open-editors` | paths, which is active, which are unsaved                              | no                     |
| `selection`    | selected text with path and lines                                      | no                     |
| `problems`     | the Problems panel, bounded                                            | no                     |
| `terminal`     | last finished command of each terminal and the end of its output       | every time, every mode |
| `debugger`     | threads, call stack, scopes, variables (depth 2 by default, 3 at most) | every time, every mode |

## How it works

1. `clawAI.tools.editorEnabled` (default `false`, machine scope, so only your own settings count) offers the tool. The switch is read again on every call.
2. By hand: the button, or the commands **Attach from the Editor** (`clawAI.attachFromEditor`) and **Attach Paused Debugger State** (`clawAI.attachDebugState`), puts a fenced text block in the message box. It is never sent for you, so these do not ask.
3. Terminal output comes from shell integration. Only commands finished after ClawAI loaded are seen.
4. The debugger reader sends only read requests (stack, scopes, variables) to the adapter, within 10 seconds, with limits on threads (20), frames (20), scopes (4) and variables (200 in all), see `src/core/editor-readers.constants.ts`. It stops if the program is no longer paused at that frame.
5. `src/core/runtime/runtime-operation-classification.ts` classes the three plain reads as R0 and `terminal` and `debugger` as a read at R3, so Plan, Ask, Auto and Full all ask.

## How it fails

- No shell integration, no finished command, no paused program or no active file: the answer says so (`available: false`) and tells the model not to retry.
- A debug adapter that does not answer: the reading is marked incomplete, not blocked.
- The exclusion rules (`clawAI.exclude`, `<workspace>/.clawai/ignore`) cannot be read: the reading stops.

## Security

- Never evaluates an expression, never continues or steps, never types in a terminal. There is no such operation, and the tests list that.
- Terminal text and variable values are cleaned: colour codes and hidden characters removed, known secret shapes masked, variables with secret-like names hidden whatever their value, cut to a size limit. A lazy value that would run code in the program is not read.
- The result is labelled data, not instructions, and the fenced block cannot be closed from inside.
- Excluded files, credential-named files and files outside the folder are left out of tabs, selection, problems and stack frames.
- An untrusted workspace is refused by the policy and again in the reader. The setting counts only from the user's own settings.
- The user can still have secrets that no pattern recognises: attaching a debugger state shows a warning to read the box first.

## Not verified

- Not tried in a real VS Code window, with a real terminal shell integration, or with a real debug adapter (node, python, other).
- Variable masking is pattern based. A secret with a plain name and an unrecognised shape would go through.

## Where the code and tests are

- Code: `src/core/editor-readers.constants.ts` (limits), `src/services/editor-readers-service.ts`, `src/infrastructure/editor-tool-executor.ts`, `src/services/attach-editor-commands.ts`, `src/services/features/editor-readers-feature.ts`, `src/webview/extras/editor-readers-extra.ts`.
- Tests: `tests/unit/editor-readers.test.ts`, `tests/unit/editor-readers-feature.test.ts`, `tests/unit/editor-readers-extra.test.ts`, `tests/unit/editor-tool-executor.test.ts`, `tests/unit/debug-state.test.ts`.
- Commands and settings: see the [commands reference](commands-reference.md) and [settings reference](settings-reference.md).

## Review when

- A command or setting of this feature is added, renamed or changes its default.
- A limit in `src/core/editor-readers.constants.ts` or the risk class in `src/core/runtime/runtime-operation-classification.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
