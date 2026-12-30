# A separate "Model effort" control

Requested by the owner (decision of 2026-12-30: effort must really reach the model; it is Instant until you pick).

## Before

`clawAI.effortMode` (shown as "Effort") only sized the run: turns, tool calls, time and output. The model was not asked
to think harder.

## Now

- The old control is named **Run size**. It works as before, with Ultra as the default, and `--effort` still means it.
- **Model effort** is new: Instant, Low, Medium, High, Extra high, Max (`clawAI.modelEffort`, `--model-effort`, SDK
  `modelEffort`). Nothing is sent until you pick. A pick is sent with every chat request as `X-Claw-Effort`.
- Neither control changes the other.
- A folder's own settings can set it only after you say yes, because it costs more.
- The server gives the model the nearest level it supports, stepping down, and the answer says so when it differs.

## Not verified

Not run in a real VS Code editor and no paid model call was made. It needs a server release with the effort choice
turned on; otherwise the value is ignored.

## Known edge

The control is shown even while your server has the choice turned off.

## QA record (covers this change and the live answer preview)

Run on Windows in a separate worktree. No model, no claw-ai.co request.

| Lane                              | Status  | Evidence or reason                                                                  |
| --------------------------------- | ------- | ----------------------------------------------------------------------------------- |
| L01 Unit and integration tests    | PASS    | full Vitest run; the 2 failures (a stale row count, one load timeout) pass on rerun |
| L02 Typecheck, lint, build        | PASS    | `tsc`, ESLint on changed files, Prettier, esbuild                                   |
| L03 Manual API test               | NOT_RUN | needs a deployed server; model calls were not allowed                               |
| L04 Browser or real editor test   | NOT_RUN | no editor window was opened                                                         |
| L05 Automation e2e                | NOT_RUN | the Playwright lane was not run                                                     |
| L06 RBAC and plan tiers           | NOT_RUN | no permission or plan gate changed in the extension                                 |
| L07 Widths and RTL                | NOT_RUN | needs the running panel                                                             |
| L08 UAT                           | NOT_RUN | needs a server with both switches on                                                |
| L09 Product verification          | PASS    | tests: nothing is sent until a pick; the preview is replaced by the answer          |
| L10 Business verification         | PASS    | the copy says a higher level costs more and that Stop charges the words shown       |
| L11 Regression                    | PASS    | see L01                                                                             |
| L12 Security                      | PASS    | the preview is drawn with `textContent`; folder settings need consent; no scan run  |
| L13 Performance and accessibility | NOT_RUN | not measured                                                                        |
| L14 i18n                          | PASS    | `l10n:verify`, 13 locales; not reviewed by native speakers                          |
| L15 Docs and GitHub gates         | NOT_RUN | docs updated; GitHub gates run after the push                                       |
