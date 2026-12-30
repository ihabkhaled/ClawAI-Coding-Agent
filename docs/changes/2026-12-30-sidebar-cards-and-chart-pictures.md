# The sidebar shows sources and file cards, and a chart picture opens (2026-12-30)

Found by the first signed-in run of these cards in a real VS Code, which the owner asked for. Version 1.187.0.

## Why

- **Business:** a made file costs the person's plan; it must be reachable where they asked for it.
- **Product:** the sidebar is where most questions are asked, and it was the one place without the cards.
- **Technical:** the sidebar shows a conversation without owning a session, so it did not know which one to read. The
  known file kinds were the ones the file tool may ask for, not all the ones the server makes for a chat answer.

## Before and after

- Before: the card stood only in the conversation's tab. After: the host tells the sidebar which conversation it holds
  (`sidebarThread`, `src/webview/sidebar-conversation.ts`), and it draws the same cards.
- Before: "make a chart" in Chat gave a PNG and the warning "What the server sent is not a valid file of that format".
  After: PNG, SVG, ICS, VCF, SRT, VTT, IPYNB, TEX and STL open and save too (`CHAT_ONLY_FILE_FORMATS`).

## Kept as it was

- The declared type and the first bytes must still agree, except STL, which is text or binary: only its declared type is
  checked. The name written always ends in the known extension. A kind this version does not know is refused.
- The file tool still offers only what the export route accepts.
- Other sidebar extras (context meter, branches, goal) still use the tab's conversation; only the cards changed.

## Alternatives

- Give the sidebar a real session: rejected here, it would also change its title, its offers and what a reload restores.

## Tests run

`tests/unit/chat-view-provider-sidebar-turn.test.ts`, `tests/unit/file-creation-client.test.ts`,
`tests/playwright/answer-cards.e2e.ts`, and the live run in the [QA record](../qa/2026-12-30-release-1.187.0.md).
