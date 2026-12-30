# Diagrams and math in answers

> A finished answer shows Mermaid flowcharts and sequence diagrams as pictures and TeX formulas as formulas,
> drawn inside the panel with nothing loaded from the network.

## Why

- Business: models explain designs with diagrams and formulas; showing raw source made ClawAI look weaker than
  other coding agents (backlog item 16).
- Product: a person can read the explanation without pasting it into another tool, and can always get the source.
- Technical: the full Mermaid library is large and needs inline styles, which the panel's content security policy
  forbids. A small renderer of our own needs no new dependency and no policy change.

## Before and after

- Before: `src/core/answer-rich-blocks.ts` could find the blocks, but nothing called it, and its renderer only
  printed "renders once bundled". That placeholder renderer is gone.
- After: when an answer finishes, `media/chat.js` hands it to `media/extras/answer-rich.js`, which asks the host.
  `src/core/answer-rich-view.ts` finds the blocks, lays them out and sends back shapes and MathML nodes. The panel
  creates those elements. Answers opened from history and compare cards work the same way.

## What is drawn

- Flowcharts: `graph` or `flowchart` with `TD`, `TB` or `LR`; eight node shapes; plain, dotted and thick links with
  labels; chains, `&` groups, loops back. Colours, classes and `click` targets are left out.
- Sequence diagrams: participants and actors, all one-way arrows, notes, `autonumber`, and `loop`, `opt`, `alt`/`else`,
  `par`/`and` frames. Activation bars are left out.
- Formulas in `$$...$$`, `\[...\]` (on its own lines) and `\(...\)`: fractions, powers, subscripts, roots, sums,
  integrals, limits, Greek letters, matrices, cases, aligned lines, accents and common operators.

## How it fails

- Anything outside those lists (subgraphs, other diagram types, an unknown TeX command) shows its source as a code
  block. A formula inside a sentence stays as it was written. A block is drawn whole or not at all.
- Limits (`src/core/diagram.constants.ts`, `src/core/tex-math.constants.ts`, `src/core/answer-rich-view.constants.ts`): 8,000 characters, 60 nodes, 120 links, 20 participants and 150 events per diagram; 4,000 characters per
  formula; 40 blocks and 250 ms per answer (checked between blocks). Past a limit the source is shown.
- If the host never replies, or the reply cannot be drawn, the plain answer stays on screen.
- `$x$` with single dollars is not read as math, because `$` is common in shell code and prices.

## Access

- Every picture has a name ("Flowchart. Steps: 4. Links: 3.") and a "Diagram in words" list. Formulas are MathML,
  which screen readers read. Wide pictures scroll and take keyboard focus.
- "Show source" stands under every block; an answer with formulas in its sentences offers the whole answer as
  written. "Copy" always copies the original answer.

## Security

- The answer is untrusted. The host sends numbers and text, never markup. The panel creates elements only from fixed
  lists of tags and attributes, and puts text in with `textContent`. There are no scripts, images, inline styles or
  remote loads, a diagram or formula holds no link, and the content security policy is unchanged. Links in the answer's
  own text are described in [SECURITY.md](../../SECURITY.md), "Links and tables in answers".
- The request is checked with zod and capped at 200,000 characters.

## How to use

- Nothing to switch on: no command and no setting. A finished answer that holds a Mermaid block or a formula is drawn automatically.
- Tests in `tests/unit/`: `answer-rich-blocks.test.ts`, `answer-rich-view.test.ts`, `answer-rich-script.test.ts`, `diagram-flowchart.test.ts`, `diagram-sequence.test.ts`.

## Size

`media/extras/answer-rich.js` is about 7.2 KB (7,231 bytes) and `answer-rich.css` about 2.7 KB (2,710 bytes), not minified. No dependency was added.

## Not verified

Unit tests exist (above). Nobody has looked at the pictures in a real VS Code yet.
Label widths are estimated on the host, so an unusually wide interface font could make text touch the edge of its box.

## Review when

- A drawn kind is added (a new diagram type or TeX command), or a limit in `src/core/diagram.constants.ts` or `src/core/tex-math.constants.ts` changes.
- `media/extras/answer-rich.js` grows past the sizes stated above.

Last verified: 2026-12-24 against version 1.148.0.
