# Ask from a code comment

> Type `// add a retry here AI!` in your code and save: the agent does it. End with `AI?` to ask a question instead.

## Why

- Business: a request made where the work is, without opening the chat, makes the paid agent useful more often.
- Product: the comment already says where and what. The idea is known from
  [Aider's watch mode](https://aider.chat/docs/usage/watch.html); item 2 of the
  [competitor study](../../parity/competitors-2026-12-windsurf-cline-others.md).
- Technical: comments are repository content, so a naive version would let any cloned repository start an agent. This one
  follows what the user types and never searches files for markers.

## How to use

- Setting `clawAI.commentRequests.enabled`, default `false`, application scope (your own settings only; see [settings-reference](settings-reference.md)). There is no command.
- Type a line comment that ends with `AI!` (change) or `AI?` (question) and save.

## Before and after

- Before: the user opened the chat and described the file and place.
- After: with `clawAI.commentRequests.enabled` on (user settings, off by default), a saved comment starts a new conversation
  with the comment, the file and its line and columns.

## How it works

1. `src/services/comment-request-watcher.ts` records which characters the user typed. A character counts when the change is
   one character, in the focused editor, and the editor reports a caret move caused by the keyboard right behind it.
2. On a save by the user, `src/core/comment-request.ts` looks only at text typed since the last such save. The marker must
   end a line comment (`//`, `#` or `--`, by language).
3. `src/services/comment-request-runner.ts` asks when needed. `AI!` starts an ordinary agent run. `AI?` sends a chat turn with
   up to 60 lines on each side of the comment (`COMMENT_EXCERPT_LINES_AROUND`, at most 24,000 bytes; both in `src/core/comment-request.constants.ts`); a chat turn cannot change files.

## What does not start a run

A marker already in the file; a git pull or checkout; a file changed on disk; an agent or extension edit; a formatter; any
paste or completion longer than one character; undo and redo; several carets; an automatic save; a file outside the selected folder; a
credential file; a language without a known comment sign (Markdown, for example); block comments; `AI!` inside a string.

## How it fails

- It fails closed: when it is not sure the marker was typed, nothing happens. Type the marker again and save.
- A marker is used once, even if you decline or the run cannot start (signed out, for example; a message says why).
- A second request made during a run waits in the queue when Runtime V2 is used. The older engine can run two conversations at once.

## Security

- The first request in each folder asks and shows the comment. The answer is kept by the editor, not in the repository.
- If any word of the comment was not typed by the user, it asks every time and shows the text.
- One marker starts at most one run, and an agent's own edit is never typed text, so there is no loop.
- The comment is quoted, secrets are masked and invisible characters are shown. The prompt says that all other comments are data.
- No approval is relaxed. No context mode is used, so a comment cannot choose files to attach. Code excluded from context is
  not sent with a question.

## Tests

- Unit tests in `tests/unit/`: `comment-request.test.ts`, `comment-requests-feature.test.ts`. A line longer than 2,000 characters is never read as a comment.

## Not verified

- The page was first written without a run in a real editor; unit tests exist now, a real editor run is not recorded.
- The keyboard signal comes from the VS Code API description. Input methods and Vim-style extensions may not produce it;
  the feature then does nothing.
- Whether Ctrl+S on a file that auto save has already written raises a save event. If it does not, auto save users must
  change something before saving.
- If the agent or another extension saves the file after you typed a marker but before you saved, that save may count as yours.

## Review when

- `clawAI.commentRequests.enabled` changes its default or scope, or a marker is added in `src/core/comment-request.constants.ts`.
- `src/services/comment-request-watcher.ts` changes what counts as typed text.

Last verified: 2026-12-24 against version 1.148.0.
