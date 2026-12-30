# 2026-12-30: tables, links and right-to-left answers

Asked by: the owner (rich answers request of 2026-12-30, stage 1 for the coding agent). Version: 1.185.0.

## Why

- Business: an answer with a comparison shown as raw pipes, or Arabic laid out backwards, looks broken next to the web
  app, which already draws both.
- Product: a person can read a table, follow a link and read Arabic without copying the answer elsewhere.
- Technical: the panel cannot import the web app (this repository builds alone), so the host reads the Markdown and the
  web's direction rule is copied with its test sentences.

## Before

Tables were shown as left-to-right code. Links stayed as typed. A block followed its first letter, so an Arabic
sentence that opened with an English name read left to right.

## After

- Tables, with alignment, per-cell direction and their own scroll box. A table inside a list item works.
- Labelled Markdown links, addresses in angle brackets and bare addresses; the host checks and opens them.
- Every block of a finished answer (chat, history and Compare cards) takes the direction of its own words. A list keeps
  its markers on one side and isolates an item that reads the other way. An answer with right-to-left letters is laid
  out even when it holds no Markdown.
- One new translated string, "Table" (the name of the scroll box).

## Alternatives

- A Markdown library in the webview: it builds HTML from model text, which the panel forbids, and grows the package.
- `<a href>`: see [ADR 0030](../adr/0030-links-in-answers-are-opened-by-the-host.md).
- Drawing tables in `media/chat.js`: the file is already large and another change was editing it; only the one pattern
  that decides what is drawn changed there.

## Not done

- Text still streaming and the prompt bubble follow the first letter only.
- A table inside a blockquote, or one whose pipe-less row holds a display formula, is not laid out as a table.
- Sources, file cards, the media list and thinking seconds are the next part of stage 1.

## Tests

- Unit: `text-direction.test.ts`, `answer-tables-and-links.test.ts`, `answer-rich-script.test.ts`,
  `answer-rich-view.test.ts` and the related answer, chat, diagram and localization suites (631 tests, passed,
  Node 24; `.nvmrc` names 22).
- Browser, headless Chromium with the real parser and a scripted editor bridge: `answer-tables-links.e2e.ts`, passed.
- `tsc`, `eslint` on changed files, `prettier`, `scan:paths`, `inventory:verify`, `package:audit`, build: passed.
- Not run: a real editor, the extension-host lanes, the full suite, a live backend. No paid model call.

## Files

`media/chat.js`, `media/extras/answer-rich.js`, `media/extras/answer-rich.css`, `src/core/answer-direction.ts`,
`src/core/answer-inline.ts`, `src/core/answer-link.ts`, `src/core/answer-link.constants.ts`,
`src/core/answer-table.ts`, `src/core/answer-markdown.ts`, `src/core/answer-markdown.constants.ts`,
`src/core/answer-markdown.types.ts`, `src/core/answer-rich-view.ts`, `src/core/answer-rich-view.types.ts`,
`src/core/text-direction.ts`, `src/core/text-direction.constants.ts`, `src/core/text-direction.types.ts`,
`src/services/features/answer-rich-feature.ts`, `src/webview/extras/answer-rich-extra.ts`,
`scripts/generate-locales.mjs`, `scripts/answer-table-translations.mjs`, `l10n/bundle.l10n*.json`,
`tests/unit/text-direction.test.ts`, `tests/unit/answer-tables-and-links.test.ts`,
`tests/unit/answer-rich-script.test.ts`, `tests/unit/answer-rich-view.test.ts`,
`tests/playwright/answer-tables-links.e2e.ts`.
