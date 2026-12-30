# Charts, sources and file cards under answers (2026-12-30)

Requested by the owner (rich answers). Version 1.185.0.

## Why

- **Business:** an answer with numbers, sources or a made file looked unfinished beside other assistants.
- **Product:** a chart should be a chart; a source and a file should be one click away.
- **Technical:** the server already stores `citations`, `generationId` and `mediaGenerations` beside an answer; the
  panel was sent only the words.

## Before and after

- Before: a ```chart block was code; history showed words only; a chat file was offered once, in a notification.
- After: the chart is drawn; saved answers list sources and have file and media cards.

## Alternatives

- Add metadata to the history message in `chat.js`: rejected, a separate extra keeps `chat.js` untouched.
- A chart library: rejected, the diagram shapes are enough and keep the package small.
- Play media in the panel: later; needs a private cache and `media-src` in the content security policy.

## Tests run and QA lanes

| Lane                                                                                        | Result                                                                                                                                        |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, eslint on changed files                                                          | PASS                                                                                                                                          |
| Unit: chart, attachments, file open, rich view, wiring, markup, localization                | PASS                                                                                                                                          |
| Whole vitest suite                                                                          | 36 failed under load (timeouts) and in two new files; every failing file passed when rerun after the fixes; the whole suite was not run again |
| Headless browser (`answer-cards`, `answer-tables-links`, `compare-live`, `turn-navigation`) | PASS, 23 before the live-answer case was added                                                                                                |
| Right to left, narrow panel (320 px)                                                        | PASS in the headless browser                                                                                                                  |
| Security: hostile addresses, ids, labels, capped lists, no markup                           | PASS (unit and browser)                                                                                                                       |
| 13 languages                                                                                | strings generated for 12 plus English; no per-language browser cases                                                                          |
| `scan:paths`, `inventory:verify`, `package:audit`, build                                    | PASS                                                                                                                                          |
| Akinator wiki and trace checks                                                              | PASS; `coverage --strict` and the sensitive scan report older findings                                                                        |
| Real editor, extension-host lanes, live backend, coverage gate, secret scanner              | SKIPPED                                                                                                                                       |

## Not proven

- The chart block format is this client's reading of the plan; the server does not yet tell models about it.
- A card under an answer that has just finished appears only when the stored words match what the panel shows.
- `deliveredFileIds` are not shown: they carry no name or type.
