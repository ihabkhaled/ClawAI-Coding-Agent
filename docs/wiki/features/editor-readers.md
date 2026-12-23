# Look at the editor: open files, terminal, paused debugger

> The agent can read what you have open, selected, printed and paused. It only reads. Terminal and debugger reads ask you every time.

## Why

- Business: items "Read my terminal and open files" in `../../parity/competitors-2026-12-claude-codex-cursor.md` and "Attach the paused debugger" in `../../parity/competitors-2026-12-antigravity-copilot-kiro.md`. Rival editors already do this.
- Product: users paste a stack trace or a failing command by hand. The editor already has it.
- Technical: the diagnostics module, the terminal capture of `clawAI.attachTerminalOutput` and the redactor existed. The debugger reader and the tool are new.

## Before and after

- Before: the agent knew only the files it opened itself. A user copied terminal text or variable values into the box.
- After: a read-only tool `workspace.editor` (off by default) with five operations, and an **Attach from the editor** button.

| Operation      | Returns                                                          | Asks                   |
| -------------- | ---------------------------------------------------------------- | ---------------------- |
| `open-editors` | paths, which is active, which are unsaved                        | no                     |
| `selection`    | selected text with path and lines                                | no                     |
| `problems`     | the Problems panel, bounded                                      | no                     |
| `terminal`     | last finished command of each terminal and the end of its output | every time, every mode |
| `debugger`     | threads, call stack, scopes, variables to depth 3                | every time, every mode |

## How it works

1. `clawAI.tools.editorEnabled` (user settings only, off) offers the tool. The switch is read again on every call.
2. By hand: the button, or **ClawAI: Attach from the Editor** and **Attach Paused Debugger State**, puts a fenced text block in the message box. It is never sent for you, so these do not ask.
3. Terminal output comes from shell integration. Only commands finished after ClawAI loaded are seen.
4. The debugger reader sends only read requests (stack, scopes, variables) to the adapter, within 10 seconds, with limits on threads, frames, scopes and variables. It stops if the program is no longer paused at that frame.
5. `src/core/runtime/runtime-operation-classification.ts` classes the three plain reads as R0 and `terminal` and `debugger` as a read at R3, so Plan, Ask, Auto and Full all ask.

## How it fails

- No shell integration, no finished command, no paused program or no active file: the answer says so (`available: false`) and tells the model not to retry.
- A debug adapter that does not answer: the reading is marked incomplete, not blocked.
- The exclusion rules (`clawAI.exclude`, `.clawai/ignore`) cannot be read: the reading stops.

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

Tests: `tests/unit/editor-readers.test.ts`, `editor-readers-feature.test.ts`, `editor-readers-extra.test.ts`, `editor-tool-executor.test.ts`, `debug-state.test.ts`.
