# Pages inside the chat panel

> History, settings, usage and the other lists open inside the chat, from its More actions menu.

## Business why

_Unknown - ask the owner and record the answer._

## Product why

The owner's new design puts these places in the panel instead of only in VS Code views and pickers (1.178.0).

## What the user gets

History, Rewind, Needs you, Agents and runs, Review findings, Delivered files, Specs, Plugins and MCP, Usage,
Permissions, Server, Pair with phone and Settings. History can be searched. Settings rows open VS Code settings. A
"Needs you" row opens the chat and has no Approve button, on purpose: the card shows the full effect.

## How it works

- `src/webview/extras/panel-pages-extra.ts` draws the menu and an empty page; `media/extras/panel-pages.js` fills it
  with text only.
- `src/services/features/panel-pages-feature.ts`, `panel-pages-account.ts` and `panel-pages-work.ts` build the pages;
  Agents and Specs are added by their own features through `panelPagesFor(chatView)`.
- The panel gets numbers for commands ([ADR 0028](../../adr/0028-the-panel-sends-page-numbers-never-commands.md)).

## Tests and evidence

`tests/unit/panel-pages.test.ts`. Not verified: no page was opened in a real editor against real data.

## Known gaps

See [requirements](../requirements/README.md#decided-or-designed-not-built-2026-12-30).

## Review when

A page is added, or a page gains a button that changes something.
