# Chat navigation: find, pin, quote, code buttons, bookmarks

Part of the [feature wiki](README.md). Written 2026-12-23.

## What it is

A small row above the message box with four tools, and buttons on answers:

- **Find** (also Ctrl/Cmd+F inside the panel): type a word, see the count ("3 of 12"), move with Enter and
  Shift+Enter or the next and previous buttons, close with Escape. Matches are painted without changing the page, so
  closing leaves nothing behind.
- **Pin conversation**: pinned conversations come first in the history list (marked with a star) and are kept on the
  ClawAI server, so they follow the account to every computer. The palette command "Pin or Unpin a Conversation" does
  the same for any conversation.
- **Quote selection**: select text inside any message, press the button, and it lands in the message box as a `>` quote.
- **Bookmark** on every finished answer, and a **Bookmarks** list that opens the conversation and scrolls back to that
  answer. Only ids and times are stored, on this computer, per account and server (at most 200, `MAX_CHAT_BOOKMARKS` in `src/core/chat-navigation.constants.ts`).
- **Code in this answer (n)** under an answer that has fenced code: Copy, Insert at cursor, Apply to a file, Save as new
  file, Open in a new editor.

## How to use

- No setting and no command of its own except the palette command "Pin or Unpin a Conversation" (`clawAI.pinConversation`); everything else is buttons in the panel. See [commands-reference](commands-reference.md).

## Why

Business: long conversations are where users give up or start over; being able to find, mark and reuse something
keeps them in the product. Product: Claude, Codex, Cursor and Copilot all offer find, pins and code buttons
([claude-codex-cursor](../../parity/competitors-2026-12-claude-codex-cursor.md), [antigravity-copilot-kiro](../../parity/competitors-2026-12-antigravity-copilot-kiro.md), [windsurf-cline-others](../../parity/competitors-2026-12-windsurf-cline-others.md)). Technical: one extra (`chat-navigation`) holds all of it, so `chat.js` changed
by a single line.

## Before and after

Before: no search in the panel, no pins in the panel, code in an answer could only be copied by hand, and an answer
could not be marked. After: all of the above.

## How it works

- Panel: `src/webview/chat-navigation-markup.ts` (markup, all strings carried in data attributes),
  `media/extras/chat-navigation.js` and `.css`. The script watches the conversation, adds the bookmark button and the
  code list to each finished answer, and reads and writes text with `textContent` only.
- Host: `src/services/features/chat-navigation-feature.ts`. Every message from the panel is checked with zod
  (`src/core/chat-navigation-message.ts`). Bookmarks live in `ChatBookmarkStore`; pins go through
  `setConversationPinned`; code buttons go through `CodeBlockActions`.
- `chat.js` writes the saved message id on each turn (`data-message-id`), which bookmarks and jumps need.
- A live answer has no saved id yet: the host finds the saved message with the same text among the last 50.

## How it fails

- Code is never written by the buttons themselves. Insert, Apply and Save build an edit plan for `SafeEditService`:
  the normal review, trust check, path guard and undo. An untrusted workspace refuses all three. Open in a new editor
  writes nothing.
- A path in the code fence that leaves the workspace is dropped. A block over 200,000 characters only gets Copy.
- Bookmark list full (200): a warning, nothing is lost. Answer not saved yet: a spoken notice, try again.
- Bookmarks of another account are never shown; a damaged stored value reads as empty.

## Security

Everything shown comes from the conversation and is untrusted: titles, answer text, code fences. The panel never builds
markup; the host validates every field and size. No new setting widens anything.

## Tests

- Unit tests in `tests/unit/`: `chat-navigation-feature.test.ts`, `chat-navigation-markup.test.ts`, `chat-navigation-message.test.ts`, `chat-bookmarks.test.ts`.

## Not verified (no browser or editor was run)

- Ctrl/Cmd+F: whether the editor forwards the key to the panel before its own find.
- Painted matches need the CSS Custom Highlight API; without it only the current answer gets an outline.
- Find searches the text that is in the panel. The panel does not virtualise its list, so every loaded answer is searched;
  a conversation that is only partly loaded is only partly searched.
- A live answer with a drawn diagram or formula may not match its saved text, so bookmarking it can say "not saved yet"
  until the conversation is reopened.

## Review when

- A navigation button is added or removed, or `MAX_CHAT_BOOKMARKS`, `RECENT_ANSWERS_READ` or a code-block limit in `src/core/chat-navigation.constants.ts` changes.
- `src/services/features/chat-navigation-feature.ts` changes what the host accepts from the panel.

Last verified: 2026-12-24 against version 1.148.0.
