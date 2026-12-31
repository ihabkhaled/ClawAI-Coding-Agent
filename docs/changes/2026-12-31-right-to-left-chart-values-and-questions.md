# Right-to-left chart values and question cards (2026-12-31)

Found while testing rich answers in every language. Version 1.191.0.

## Why

- **Business:** the same question and chart must read the same in the web app and in the editor.
- **Product:** "ms 25.5" is a wrong value to an Arabic reader.
- **Technical:** a right-to-left line reorders a number and a Latin unit; `dir="auto"` reads only the first letter.

## Before and after

- Before: chart value lines with an Arabic label were painted unit first; a question header or option that opens with
  "Python" was laid out left to right.
- After: the value is wrapped in a Unicode isolate when the label is right to left; the question card uses
  `window.clawExtras.textDirection`, the rule of `src/core/text-direction.ts` (30% of the letters).

## Alternatives

- Send directions from the host with the question: rejected, it changes the question shape in several places.

## Not changed

The long question text still takes its direction line by line from its first letter.

## Tests run

Unit: `answer-languages` (13 locales), `answer-rich-script`, and the answer, question and chat files. Browser, extension
host, real editor and live backend: SKIPPED.
