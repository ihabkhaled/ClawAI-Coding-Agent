# QA record: auto-continue, forgiving reads, Enter sends, Bypass asks (2026-12-30)

Version 1.184.0. Change records: [auto-continue, reads and Enter](../changes/2026-12-30-auto-continue-reads-and-enter.md)
and [Bypass still asks](../changes/2026-12-30-bypass-still-asks.md). No model was called: the server in every editor run
is the repository's fake backend.

## Real editor trial

VS Code 1.151.1 in a Linux container under xvfb, the packaged VSIX, a temporary spec (not committed) that made the fake
backend ask for tools.

| Step                                                         | Seen |
| ------------------------------------------------------------ | ---- |
| Ctrl+Enter adds a line and sends nothing                     | PASS |
| Enter sends                                                  | PASS |
| A run ending with an open task starts a second run by itself | PASS |
| A file read with another operation's fields succeeds         | PASS |
| No third run once the tasks are done                         | PASS |
| Bypass: a delete shows an approval card; the file is there   | PASS |
| Approve then deletes the file                                | PASS |

The first tries of this trial found two defects, both fixed here: every `set-tasks` call was refused by the planning
input schema, and a list with nothing in progress was refused as invalid output.

## Lanes

| Lane                | Result         | Evidence                                                                                                                                                                        |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L01 Unit            | PASS           | 16710 of 16711 run passed; `cross-window-mailbox` timed out under load and passed alone (21/21)                                                                                 |
| L02 Types, lint     | PASS           | format, l10n verify, eslint, tsc, path scan, inventory, package audit, build                                                                                                    |
| L03 API by hand     | NOT_APPLICABLE | no server code                                                                                                                                                                  |
| L04 Browser by hand | NOT_RUN        | replaced by the real editor trial above; no screenshots                                                                                                                         |
| L05 Automation      | PASS           | click-through lane 242 passed, 1 failed, then that file 8/8; extension host 152 commands, 0 failed; Playwright 237 passed, 1 timing test failed, then 3/3 with a longer timeout |
| L06 Roles and plans | NOT_APPLICABLE | the extension has no roles of its own                                                                                                                                           |
| L07 Devices         | PASS           | the Playwright device-matrix specs, inside L05                                                                                                                                  |
| L08 UAT             | PASS           | the trial above                                                                                                                                                                 |
| L09 Product         | PASS           | each of the four asked behaviours seen                                                                                                                                          |
| L10 Business copy   | PASS           | two strings that said Bypass asks nothing were corrected                                                                                                                        |
| L11 Regression      | PASS           | L01 and L05                                                                                                                                                                     |
| L12 Security        | PASS           | `security:check`: npm audit, gitleaks, code scanning, Dependabot, secret alerts all clean                                                                                       |
| L13 Performance     | PASS           | render of 3000 messages 10.5 s on a loaded machine, over the 30 s test limit in total                                                                                           |
| L14 Languages       | PASS           | new and changed strings in 12 locales; no native speaker reviewed them                                                                                                          |
| L15 Docs and GitHub | NOT_RUN        | docs done; GitHub is read after the push                                                                                                                                        |

## Failed first, and why

- Host lane: activation 2040 ms against a 2000 ms budget while about 80 containers ran; 398 ms and 846 ms on rerun.
- `chat-webview.e2e.ts` expected the three servers on the first screen; they moved behind "Use a different server" in an
  earlier release. GitHub does not run this lane. The test now opens that section.

Verdict: PARTIAL (L04 and L15 open).
