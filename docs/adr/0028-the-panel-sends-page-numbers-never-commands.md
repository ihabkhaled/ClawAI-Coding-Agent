# 0028. Pages inside the chat panel send numbers, never command names

Status: accepted, 2026-12-30 (1.178.0). Written down 2026-12-30.

## Why

- **Technical:** the webview renders untrusted text, so it must not be able to choose what the host runs
  (`src/services/panel-pages/panel-page-registry.ts`).

## Decisions

1. A feature registers a page builder with `panelPagesFor(chatView)`.
2. Before a page is posted, every command in it is replaced by a number. The host runs only what its own last page
   holds under that number.
3. The webview draws titles, rows and buttons as text.

## Consequences

- A new page needs no new inbound message type.
- Tests: `tests/unit/panel-pages.test.ts`.
