# Quotes and tasks are drawn, a disguised link shows its real host, a stopped answer is drawn (2026-12-30)

Found by the test wave the owner asked for. Version 1.187.0.

## Why

- **Business:** a link that says one bank and opens another is how people are robbed; the panel must not help it.
- **Product:** quotes, italics and task boxes are ordinary in answers, and a stopped answer is still an answer.
- **Technical:** the panel only handed finished answers to the renderer, and the parser knew no quote, rule or slanted
  words.

## Before and after

- Before: `[https://bank.test](https://evil.test)` showed only the first address; the real one was in the hover title.
  After: the words are followed by `(evil.test)`.
- Before: a stopped answer stayed raw until the conversation was reloaded. After: it is drawn at Stop.
- Before: `> quote`, `*word*`, `~~word~~`, `---` and `- [ ] task` were shown as typed. After: they are drawn.

## Alternatives

- Refuse to link a disguised address: rejected, a harmless label such as `Node.js` would lose its link.
- Real checkboxes for tasks: rejected, ticking one could change nothing.
- A start field that asks the server for the chart format: built, then taken out before release. The server gives the
  same format to every surface under its own switch, `chat.richAnswersChartsEnabled`.

## Tests run

`tests/unit/answer-quotes-tasks-hosts.test.ts`, `tests/playwright/answer-marks-and-stop.e2e.ts`, and the live results in
the [QA record](../qa/2026-12-30-release-1.187.0.md).
