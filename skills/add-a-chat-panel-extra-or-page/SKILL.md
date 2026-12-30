---
name: add-a-chat-panel-extra-or-page
description: Add a control, card or in-panel page to the chat webview without growing chat.js. Use for any new panel feature or page.
---

# Add a chat panel extra or page

## When to use

A new control, card or list in the chat panel.

## When NOT to use

A VS Code view, command or setting only (`skills/add-a-command-or-view`).

## Procedure

**An extra** (its own behaviour in the panel):

1. `src/webview/extras/<name>-extra.ts` exports a `ChatExtra` (`id`, optional `markup`).
2. Add it to `CHAT_EXTRAS` in `src/webview/chat-extras.ts`, in drawing order.
3. `media/extras/<name>.js` and `.css`: plain files, text only, no `innerHTML`. Both file names are the extra's `id`.
4. Data from saved messages: ask the host with `clawExtras.threadId()` (see `answer-attachments`) instead of editing
   `media/chat.js`.

**A page** (a list opened from More actions):

1. Add its id and label to `renderPageNav` in `src/webview/extras/panel-pages-extra.ts`.
2. Register a builder with `panelPagesFor(chatView).add(id, build)`; it returns a `PanelPage`
   (`src/core/panel-page.types.ts`). Buttons name commands on the host; the panel only gets numbers (rule 41).
3. Do not put an approval on a page: the card shows the full effect.

Test it in the sidebar too: it has no session, so use `clawExtras.answersThreadId()` for the answers on screen.

Then: strings in all 12 locales (`skills/add-a-translated-string`), `npm run inventory:surface`.

## Commands

```bash
npx vitest run tests/unit/panel-pages.test.ts tests/unit/chat-markup.test.ts
npm run l10n:build
```

The headless browser lane is `npm run test:playwright`.

## Pitfalls

- A patch or commit that leaves out a new file compiles nowhere; check `git status` for untracked files.
- Unit and browser tests use a fake host; a page is not proven until it runs in a real editor.

## Definition of done

The extra or page is registered, its strings are translated, the unit tests pass, and what was not seen in a real
editor is named.

## Review when

`CHAT_EXTRAS` or the panel page types change.

Last verified: 2026-12-30 against version 1.178.0.
