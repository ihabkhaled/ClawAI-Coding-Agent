# Branch a conversation

> From any saved answer, start a new conversation that carries everything up to it. The original is not touched, and both show a link to the other.

## Why

- Business: people try a second approach only if the first is safe. Today they copy text by hand or lose the first path.
- Product: "what if I had asked it differently" is a common step. A branch makes it one click. The idea is public (item G4 in the [claude-codex-cursor competitor study](../../parity/competitors-2026-12-claude-codex-cursor.md)); the code is ours.
- Technical: the server already has the route, so nothing is re-sent from the editor.

## Before and after

- Before: the panel could rewind (delete later turns) or start fresh. Neither keeps both paths.
- After: a **Branch from here** button on each saved answer, and "Branch Conversation" (`clawAI.branchConversation`) in the palette (pick an answer from a list, newest first). No setting belongs to it; commands are listed in [commands-reference](commands-reference.md).

## How it works

- `POST /chat-threads/:id/branch` with `fromMessageId` makes the copy on the server (messages up to and including that answer). `GET /chat-threads/:id/lineage` returns the parent and the branches (the page used to say up to 50; that is a server limit and is not checked in this repository).
- The new conversation opens in a new panel. Every open panel looks at its links again.
- A "Branched from" row on the branch, and a "Branches" row on the original, each open the other. The panel can open only conversations the host listed for it.
- It counts as one new chat in the plan's daily limit. The message after branching says that both conversations work on the same files.
- Files: `src/services/features/conversation-branch-feature.ts`, `src/services/conversation-branch-service.ts`, `src/backend/thread-branch-client.ts`, `src/core/conversation-branch.ts`, `src/webview/extras/conversation-branch-extra.ts`, `media/extras/conversation-branch.js`.

## How it fails

- Server refusal (limit reached, message not in this thread, signed out): the usual failure notice; nothing opens.
- Double click: one branch.
- Account switched during the copy: nothing is shown to the other account.
- Original deleted: the branch says so instead of showing a link.
- Links cannot be read: the conversation works normally without them.

## Security

- The server checks that the message belongs to the thread and to the user; the panel's message is validated with zod (strict, bounded ids).
- Link text is set with `textContent`; titles are conversation data, never markup.

## Tests

- Unit test: `tests/unit/conversation-branch.test.ts`.

## Not verified

- No real editor or server run; the unit tests mock both. Needs a manual pass with two panels.
- The agent's file changes are not branched: a branch shares the working folder, and the checkpoint of the original is not copied.

## Review when

- `clawAI.branchConversation` is renamed, or the branch or lineage route in `src/backend/thread-branch-client.ts` changes.
- A branch starts to carry the agent's file checkpoint.

Last verified: 2026-12-24 against version 1.148.0.
