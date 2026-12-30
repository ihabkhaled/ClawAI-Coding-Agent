# New chat design, pages inside the panel, automatic web and creation tools

Release 1.178.0, 2026-12-30, commit `84216a1f`. Requested by the owner (decisions of 2026-12-29 and 2026-12-30).

## Why

- Product: the panel follows the new design, the agent searches and creates without being set up first, and the places
  that were only VS Code views open inside the chat.

## Behaviour

- One permission mode selector; Autonomous Scoped is shown as **Auto** with the same limits. Shift+Tab moves between
  Manual, Accept edits and Plan only.
- Microphone beside +, a short + menu with More options, a context ring, a running-agents count with Stop, a line when
  the model changes, three starting suggestions.
- Thirteen pages open inside the panel from More actions ([panel pages](../wiki/features/panel-pages.md)).
- Delete Conversation with a confirmation; tabs return after a reload; a set of regression fixes (changelog 1.178.0).
- Web research Automatic and creation tools on ([ADR 0026](../adr/0026-web-research-and-creation-tools-are-on-by-default.md)).

## Alternatives

Kept on purpose: the Run selector stays on the composer row, Strict stays in the mode menu.

## Security

The panel sends page numbers, never command names ([ADR 0028](../adr/0028-the-panel-sends-page-numbers-never-commands.md)).

## Not verified

Nothing was run in a real VS Code editor. Translations of the new strings were not reviewed by native speakers. No QA
evidence record or security pass is recorded for this release.

## Knowledge added after the release

Written 2026-12-30: `skills/add-a-chat-panel-extra-or-page/SKILL.md`, ADRs 0025 to 0028, the wiki pages, rules 39 to 41.

## Follow-up in 1.179.0

- One server choice at sign-in, a searchable model picker with effort levels, and restyled Compare, Model team, Browser check and approval cards. Approval cards show the same lines in the same order.
- Fixed: Escape closes the context panel when there is no breakdown to focus.
