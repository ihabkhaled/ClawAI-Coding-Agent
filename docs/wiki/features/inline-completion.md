# Inline Tab completion (experimental)

> Suggests code at the cursor while you type; Tab accepts it. Off until you turn it on.

## What it does

1. Turn on `clawAI.inlineCompletion.enabled` (default `false`, application scope, so only your own settings count).
2. Pick a model from the signed-in catalogue (command **Choose the Inline Completion Model**). It is never typed.
3. Stop typing for 0.6 seconds: the code around the cursor goes to that model and the answer appears as grey text.
4. The status bar item shows the state and today's use, and pauses or resumes suggestions in this window (command **Pause or Resume Inline Completion**, `clawAI.inlineCompletion.togglePause`). The model command is `clawAI.inlineCompletion.selectModel`.

## Why

- Business: item 19 of the [feature backlog](../../plans/2026-12-05-feature-backlog.md); other editors sell this as a core
  feature. The experiment shows whether users want it before a backend route is priced and built.
- Product: short completions without opening the chat.
- Technical: the backend has **no dedicated fast completion route**. Each suggestion is one ordinary model question
  (`host.models.ask`), with its own archived helper thread on the account. It uses the plan allowance or credit and may
  be slow. The setting text says so.

## Before and after

- Before: no inline suggestions.
- After: the same, unless the user switches them on. While off, untrusted, paused, without a model or under zero data
  retention, no provider is registered, so typing costs nothing.

## Limits

| Limit                    | Value                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| Code sent                | at most 3,000 characters before the cursor and 1,000 after, whole lines only              |
| Requests per day         | `clawAI.inlineCompletion.maxRequestsPerDay`, 50 by default, 1 to 1,000 (`INLINE_DAILY_*`) |
| Requests at once         | one per window; typing on stops it                                                        |
| Answer                   | 20 lines, 1,500 characters, 30 seconds                                                    |
| Memory of recent answers | 20 answers for 5 minutes, never on disk; typing a suggestion out costs no request         |

## How it fails

- Error or timeout: no suggestion, then a wait of 30 seconds, doubling to 15 minutes, until one succeeds.
- Daily limit: one notice, then nothing until the next local day.
- Plan or credit refusal: paused with a notice.
- The chosen model disappears: one notice; no other model is used instead.

## Security

- Only user settings count; a repository cannot switch it on or raise the limit.
- Nothing is sent from: untrusted workspaces, zero data retention (setting or organization), files outside the workspace
  folder (also through a link), sensitive names (`.env`, keys, credentials), files matched by `clawAI.exclude` or a
  `.gitignore`, binary files, files over 200,000 characters (`INLINE_FILE_LIMIT`), and files where the secret scan finds a key anywhere. If a
  check cannot be made, the answer is no.
- A line that looks like it assigns a password or token gets no suggestion; such values elsewhere are masked.
- With `LOCAL_ONLY` or `PRIVACY_FIRST` routing, only models on the user's own machine can be used.
- Answers are plain text, inserted only when accepted. One with hidden or direction-changing characters is dropped.

## Known gaps

- A request stopped by typing still counts against the daily limit, and may still be metered by the server.
- The limit is per computer. Two windows asking at the same moment can pass it by a request or so.
- Git's global ignore file and `.git/info/exclude` are not read. A `.gitignore` rule is applied even to a tracked file.
- Notebook cells and unsaved new files get no suggestions.
- The secret scan recognises known shapes; it cannot prove that a file holds no secret.

## Not verified

Not checked: a real editor, a real model, latency, answer quality, and cost per day. The unit tests were not re-run for this page.

## Where the code and tests are

- Limits: `src/core/inline-completion.constants.ts`. Core: `src/core/inline-completion-answer.ts`, `inline-completion-budget.ts`, `inline-completion-cache.ts`, `inline-completion-window.ts`.
- Service: `src/services/inline-completion-provider.ts`, `inline-completion-controller.ts`, `inline-completion-file-guard.ts`.
- Tests (in `tests/unit/`): `inline-completion-core.test.ts`, `inline-completion-file-guard.test.ts`, `inline-completion-feature.test.ts`.
- Lists of all commands and settings: [commands reference](commands-reference.md), [settings reference](settings-reference.md).

## Review when

- A command or setting of this feature is added, renamed or changes its default, or the backend gets a dedicated completion route.
- A limit in `src/core/inline-completion.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
