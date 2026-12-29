# Chat panel redesign

Release 1.170.0, 2026-12-29. Requested by the owner.

## Why

- Business: _Unknown - ask the owner and record the answer._ (Beyond the request itself, no business reason is recorded.)
- Product: the owner asked for the chat to read like a clean chat ("the new design is barely visible", see [narration](2026-12-29-narration-lines.md)). A two-line header, two-row composer and a card around every message took room from the conversation.
- Technical: the panel showed Markdown as written, and the history and model lists were native controls that cannot group rows by day or show a cost mark in its own column.

## Before and after

| Part                    | Before                                                                                      | After                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Header                  | Actions inline on wide panels, wrapping; model card, tokens, routing and mode badge visible | One row: title, trust badge (hidden when trusted), connection, new chat, history, More. Model card, tokens and routing are in the composer add menu; the Auto badge is not shown. Copyright is under the composer                                                                                                                                                                                                                    |
| Composer                | Controls in a labelled rail                                                                 | One box: text, then add, Run, Model, Effort, Send. The add menu holds attach, browser page, dictate, focus view, goal mode, find, pin, quote, bookmarks, context meter, the other run settings, output folders and app connections. The dictation button moves beside Send while listening; the meter moves above the box when the window is tight or over, or compaction is offered. The context hint is hidden under Smart context |
| Messages                | Cards on a timeline rail, raw Markdown                                                      | No cards. The prompt is a soft bubble. Model and tokens are a quiet footer line; actions are icons shown on hover or focus (always on the last answer and touch screens)                                                                                                                                                                                                                                                             |
| Answers                 | Text as written (diagrams and formulas drawn)                                               | The host parses paragraphs, headings, lists, fenced code, tables (as code), inline code and bold into parts; the panel creates elements and sets `textContent`. Links and other syntax stay as written. Copy still copies the source                                                                                                                                                                                                 |
| Empty chat              | Four suggestion cards that filled the prompt                                                | Logo, "What should we build?" and one line                                                                                                                                                                                                                                                                                                                                                                                           |
| Approval card           | Reject, Review changes, Approve                                                             | Title first, the call in one code block, Approve, Review changes, Reject on the left                                                                                                                                                                                                                                                                                                                                                 |
| History and model lists | Native lists                                                                                | Panel lists: history pinned first, then grouped by day; models with cost marks and a tick. The `<select>` still holds the data and the choice                                                                                                                                                                                                                                                                                        |
| End of a turn           | No duration or file list                                                                    | "Worked for" in the answer footer, and a changed-files box with line counts, Review and Undo changes                                                                                                                                                                                                                                                                                                                                 |

The approval card change is layout only: it does not change what is asked or how an answer is treated. Other permission changes in the same release are not part of this record.

Limits: "Worked for" appears only for an agent or chat run whose start this panel saw, not for loaded history. The file box appears only when the run changed files in a trusted workspace; Review and Undo stay on the newest box.

## Fixes in the same release

| Before                                                      | After                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------ |
| A narrow composer squeezed the run mode and effort          | Only the model name shrinks                                        |
| A running turn had a footer; "Connecting" stayed above rows | No footer until it ends; tool rows or notes clear the waiting line |
| Right-to-left text could misplace punctuation               | `dir="auto"` on message bodies and drawn prose                     |
| The footer showed raw provider and model ids                | The catalog display name; ids only for an unlisted model           |
| Approval kind badge built from the code name                | Translated labels                                                  |
| The approval overlay blurred the chat                       | No blur                                                            |
| The add menu at 320px                                       | As wide as the composer, and scrolls                               |
| Quiet buttons lost their outline in high contrast           | Bordered                                                           |
| Model details could read as a second picker                 | Shown once, in the add menu, labelled "Current model"              |
| The bypass warning could be out of sight                    | A badge in the header                                              |
| `2**8` and globs could turn bold                            | Stay as written                                                    |
| Fenced code in a list lost its indentation                  | Only the list item's indent is removed                             |
| Markdown patterns could backtrack on long runs              | Bounded runs, linear                                               |
| Picking the open conversation reloaded it                   | Nothing happens                                                    |

## Alternatives considered

_Unknown - ask the owner and record the answer._

## Security

Answers, file paths, model names and conversation titles are untrusted: the new code draws them with `textContent` only. The answer parser returns strings, never markup.

## Tests

Tests changed or added with this work include `answer-rich-view`, `answer-rich-script`, `chat-markup`, `chat-icons`, `pickers-script`, `turn-summary`, `turn-summary-panel`, `review-all-changes-feature` and the Playwright specs under `tests/playwright/`. The documentation pass did not run them: results are _Unknown - record them after the gate._
