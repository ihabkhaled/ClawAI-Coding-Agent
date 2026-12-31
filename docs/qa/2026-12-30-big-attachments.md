# QA: bigger attachments, uploaded in pieces (2026-12-30)

Change: [bigger attachments](../changes/2026-12-30-big-attachments.md). Run on Windows, in a separate
working copy. No account, no model call, no live server.

| Lane                      | Result  | What was run                                                                     |
| ------------------------- | ------- | -------------------------------------------------------------------------------- |
| 1 Unit                    | PASS    | `tests/unit/file-client.test.ts`, attachment specs (part of `vitest tests/unit`) |
| 2 Integration             | SKIPPED | No server                                                                        |
| 3 API contract            | PASS    | Routes and bodies read against file-service DTOs; chunk, count and size limits   |
| 4 End to end (webview)    | SKIPPED | Playwright case updated, not run here                                            |
| 5 Editor host             | SKIPPED | Runs in CI                                                                       |
| 6 Manual                  | SKIPPED | No window is opened on the owner's PC                                            |
| 7 Security                | PASS    | Zero data retention blocks the piece routes; a refused scan leaves nothing used  |
| 8 Abuse                   | PASS    | Final refusal not retried; session id is URL encoded; bounded attempts           |
| 9 Performance and load    | SKIPPED | Memory of a 100 MiB message in the webview was not measured                      |
| 10 Accessibility          | PASS    | No markup change, only the text of three messages                                |
| 11 Localization           | PASS    | 3 strings in 12 locales, `npm run l10n:build`                                    |
| 12 Compatibility          | PASS    | Files of 4 MiB or less use the same request as before                            |
| 13 Failure and recovery   | PASS    | Retry, server down, cancel                                                       |
| 14 Data and privacy       | PASS    | Same fields as before; no file name or content is logged                         |
| 15 Release and regression | SKIPPED | No version bump, no VSIX, no Linux gate; the lander runs them                    |

Server scanning (not changed here): the platform's upload entry points table (its context folder) row 1 covers the
chunked routes; the assembled file is scanned at `complete`. The EICAR case through this client was
not run.
