# Changes

What this answers: what changed in the product, release by release, and where the full change records live. Part of the [project wiki](../index.md).

## Where changes are written

| What                                          | Home                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| Every release, newest first                   | [CHANGELOG.md](../../../CHANGELOG.md) (1.0.0 to 1.154.0; 1.113 is not in it) |
| One big change, with before, after and why    | [docs/changes/](../../changes/) (records, below)                             |
| The story of the project in eras              | [timeline](../history/timeline.md)                                           |
| Decisions that came with a change             | [decisions](../decisions/README.md)                                          |
| Failures of the release gate, and the fix     | [docs/CI_FAILURES.md](../../CI_FAILURES.md)                                  |
| Per-release detail for 1.98.0 and 1.99.0 only | [docs/releases/DETAILED_CHANGELOG.md](../../releases/DETAILED_CHANGELOG.md)  |

## Change records

| Date       | Record                                                                                                                | What                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 2026-12-05 | [security and opt-in tools](../../changes/2026-12-05-security-and-opt-in-tools.md)                                    | Repositories only narrow; spending and watching tools off by default                   |
| 2026-12-05 | [feature backlog wiring](../../changes/2026-12-05-feature-backlog-wiring.md)                                          | Which backlog items were built and which were left unwired                             |
| 2026-12-22 | [licence and copyright notice](../../changes/2026-12-22-licence-and-copyright-notice.md)                              | Apache 2.0 with the Commons Clause, visible notice                                     |
| 2026-12-23 | [bulk feature release](../../changes/2026-12-23-bulk-feature-release.md)                                              | The backlog and the competitor items released together                                 |
| 2026-12-24 | [safer defaults and parallel conversations](../../changes/2026-12-24-safer-defaults-and-parallel-conversations.md)    | Sandbox on by default, private files everywhere, several conversations at once         |
| 2026-12-24 | [a fake backend for the editor tests](../../changes/2026-12-24-fake-backend-for-the-editor-lane.md)                   | The editor tests sign in with no account; they found the wrong server at sign-in       |
| 2026-12-24 | [git after sandboxed commands](../../changes/2026-12-24-git-writes-under-the-sandbox.md)                              | A sandboxed command can no longer leave git something that runs outside it             |
| 2026-12-24 | [the spend limit counts money](../../changes/2026-12-24-max-spend-is-money.md)                                        | `--max-spend` stops at an amount, not at a token count                                 |
| 2026-12-24 | [a failed review is not a clean one](../../changes/2026-12-24-goal-review-merge-runs.md)                              | Goal, review and merge runs                                                            |
| 2026-12-24 | [screen control misuse results](../../changes/2026-12-24-screen-control-misuse-results.md)                            | Not passed; screen control is not released                                             |
| 2026-12-24 | [new features check](../../qa/2026-12-24-new-features-check.md)                                                       | What was checked, and how                                                              |
| 2026-12-25 | [journal owned by the host](../../changes/2026-12-25-journal-host-owned.md)                                           | 1.158.0: a tool save writes only notes on a resumable run                              |
| 2026-12-25 | [resume records](../../changes/2026-12-25-resume-records-host-owned.md)                                               | 1.157.0: route restored with project notes on; capsule written only by the host        |
| 2026-12-25 | [a resumed run keeps its route](../../changes/2026-12-25-resumed-run-route.md)                                        | 1.156.0: routing mode and picked model survive a reload                                |
| 2026-12-25 | [sub-agents keep the router mode](../../changes/2026-12-25-sub-agent-router-modes.md)                                 | 1.155.0: router modes reach sub-agents; no made-up identity refusals                   |
| 2026-12-25 | [sub-agent answers and model choice](../../changes/2026-12-25-sub-agent-answers-and-model-choice.md)                  | 1.154.0: sub-agents use your model and report back; a gone pick is never swapped       |
| 2026-12-25 | [new chat engine on by default](../../changes/2026-12-25-new-engine-on-by-default.md)                                 | 1.153.0: the engine flip, goal spend, outside-text marking                             |
| 2026-12-25 | [failure reports say where a run failed](../../changes/2026-12-25-useful-failure-reports.md)                          | 1.159.0: class, step and own frames; consent version 2                                 |
| 2026-12-26 | [desktop control released](../../changes/2026-12-26-screen-control-released.md)                                       | Screen control released and on by default                                              |
| 2026-12-28 | [run visibility](../../changes/2026-12-28-run-visibility.md)                                                          | The timeline says what a run does; Stop stops it                                       |
| 2026-12-29 | [tool rows](../../changes/2026-12-29-tool-rows.md)                                                                    | One updating row per tool call                                                         |
| 2026-12-29 | [chat redesign](../../changes/2026-12-29-chat-redesign.md)                                                            | One message box, grouped rows, inline approval card                                    |
| 2026-12-29 | [narration lines](../../changes/2026-12-29-narration-lines.md)                                                        | The model's sentence shows between the rows                                            |
| 2026-12-30 | [composer options that act](../../changes/2026-12-30-composer-options-that-act.md)                                    | Commands in Chat and Compare, honest context list, compare search                      |
| 2026-12-30 | [auto-continue, reads and Enter](../../changes/2026-12-30-auto-continue-reads-and-enter.md)                           | Released in 1.184.0                                                                    |
| 2026-12-30 | [bypass still asks](../../changes/2026-12-30-bypass-still-asks.md)                                                    | Bypass permissions still asks before destructive, administrator and production actions |
| 2026-12-29 | [bypass permissions](../../changes/2026-12-29-bypass-permissions.md)                                                  | A mode that asks nothing, and two mode fixes                                           |
| 2026-12-29 | [run limits and stop](../../changes/2026-12-29-run-limits-and-stop.md)                                                | 1.164.0 to 1.168.0                                                                     |
| 2026-12-29 | [approvals, search and Speed](../../changes/2026-12-29-approvals-search-and-speed.md)                                 | 1.172.0 to 1.177.0                                                                     |
| 2026-12-30 | [big attachments](../../changes/2026-12-30-big-attachments.md)                                                        | 50 MiB per file, 100 MiB per message, uploaded in pieces                               |
| 2026-12-30 | [tables, links and right-to-left answers](../../changes/2026-12-30-tables-links-rtl-answers.md)                       | Tables, clickable web links, direction per block                                       |
| 2026-12-30 | [charts, sources and file cards](../../changes/2026-12-30-charts-sources-file-cards.md)                               | Charts drawn; sources and made files under an answer                                   |
| 2026-12-30 | [sidebar cards, chart pictures open](../../changes/2026-12-30-sidebar-cards-and-chart-pictures.md)                    | The sidebar shows sources and file cards; a PNG or calendar made in Chat opens         |
| 2026-12-30 | [quotes, tasks, real link hosts, stopped answers](../../changes/2026-12-30-quotes-tasks-link-hosts.md)                | Drawn instead of typed; the real address beside a disguised link                       |
| 2026-12-31 | [right-to-left chart values and question cards](../../changes/2026-12-31-right-to-left-chart-values-and-questions.md) | Arabic and Persian read values and questions the right way                             |
| 2026-12-30 | [narrow charts and question direction](../../changes/2026-12-30-narrow-charts-question-direction.md)                  | Charts fit a narrow panel; question options take their own direction                   |
| 2026-12-30 | [live answer preview](../../changes/2026-12-30-live-answer-preview.md)                                                | Dimmed text while the model writes; off on the server by default                       |
| 2026-12-30 | [retired model successor](../../changes/2026-12-30-retired-model-successor.md)                                        | Released in 1.183.0                                                                    |
| 2026-12-30 | [every chat opens with the board](../../changes/2026-12-30-board-opens-every-chat.md)                                 | Released in 1.182.0                                                                    |
| 2026-12-30 | [new design, pages and defaults](../../changes/2026-12-30-new-design-pages-and-defaults.md)                           | 1.178.0                                                                                |
| 2026-12-30 | [Compare judge picker](../../changes/2026-12-30-compare-judge-picker.md)                                              | Pick the judge; a local first model no longer breaks the verdict                       |
| 2026-12-30 | [effort reaches the model](../../changes/2026-12-30-effort-reaches-the-model.md)                                      | "Run size" and a new "Model effort" control                                            |
| 2026-12-31 | [outside reading](../../changes/2026-12-31-outside-reading.md)                                                        | Pasted links and large attachments in agent runs                                       |
| 2026-12-31 | [stop during upload](../../changes/2026-12-31-stop-during-upload.md)                                                  | Nothing left on the server after Stop during an upload                                 |
| 2026-12-31 | [attachment types, chat labels, donut legend](../../changes/2026-12-31-attachment-types-and-chat-labels.md)           | Audio, phone video and iPhone photos attach; labels are translated                     |
| 2026-12-31 | [QA record, 1.197.0](../../qa/2026-12-31-release-1.197.0.md)                                                          | Gates run and what was skipped                                                         |
| 2026-12-31 | [removals, empty runs, slow uploads](../../changes/2026-12-31-removals-empty-runs-slow-uploads.md)                    | Removals ask in Bypass, a silent run fails, late uploads are deleted                   |
| 2026-12-31 | [QA record, 1.195.0](../../qa/2026-12-31-release-1.195.0.md)                                                          | Gates run and what was skipped                                                         |
| 2026-12-31 | [effort, Bypass, Enter, blank answer](../../changes/2026-12-31-qa-effort-bypass-enter-blank.md)                       | Release 1.193.0 fixes                                                                  |
| 2026-12-30 | [QA record, big attachments](../../qa/2026-12-30-big-attachments.md)                                                  | Large attachment checks                                                                |
| 2026-12-30 | [QA record, 1.185.0](../../qa/2026-12-30-release-1.185.0.md)                                                          | Four pieces merged                                                                     |

## Latest releases

- **1.151.0 (2026-12-24):** the sign-in form shows the saved server; a helper agent falls back to another model; `--prompt-file`; a commit that changes code without a document is refused.
- **1.148.0 (2026-12-23):** the context meter shows what the window holds, not every step's total; a workspace search answers within a time limit ([ADR 0020](../../adr/0020-a-workspace-search-answers-within-a-time-limit-with-what-it-found.md), [ADR 0022](../../adr/0022-the-context-meter-shows-what-the-window-holds-not-what-every-step-sent.md)).
- **1.147.0 and 1.146.0:** never published. 1.147.0 stopped at the notices check ([lesson](../../../memory/README.md)).
- **1.145.0 (2026-12-22):** the licence change.
- **1.141.0 to 1.144.0 (2026-12-05):** the changelog text is a placeholder; see [drift](../drift/README.md).
- **1.140.0 (2026-12-05):** repositories only narrow what the agent may do.

## Limits

- The changelog is written by the release tooling plus hand edits; where it disagrees with the code, the code wins and the disagreement is in [drift](../drift/README.md).

Review when: a release is published, a change record is added, or the changelog format changes.

Last verified 2026-12-24.
