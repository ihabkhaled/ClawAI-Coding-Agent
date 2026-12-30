# Charts fit a narrow panel; question options read in their own direction (2026-12-30)

Found by the test wave the owner asked for. Version 1.187.0.

## Why

- **Business:** a chart whose largest value cannot be seen reads as a wrong answer.
- **Product:** the usual sidebar is narrower than a chart, and an Arabic option must not put its full stop first.
- **Technical:** a chart is an SVG of a fixed 360px; question options had no direction of their own.

## Before and after

- Before: at 320px every chart scrolled sideways and hid values; question options and header were always left to
  right; an 80-letter option with no space pushed the question card off both sides.
- After: a 360px chart shrinks to the panel (labels get smaller); options, header and the free-text box use
  `dir="auto"`; long options wrap.

## Alternatives

- Draw the chart in the host for the panel's width: rejected, the host does not know it and the panel can be resized.
- Shrink every picture: rejected, a large diagram or a 60-column chart would become unreadable.

## Tests run

Headless browser: `answer-cards`, `question` (both extended), `answer-tables-links`. Real editor, extension host and
live backend: SKIPPED.
