# Architecture decision records

One file per decision, numbered, never renumbered. A decision that is replaced
gets a new ADR that says what it supersedes; the old one keeps its text.
The wiki's view of the same list, with the decisions that have no ADR, is
[`docs/wiki/decisions/README.md`](../wiki/decisions/README.md).

| ADR                                                                                       | Decision                                                                                             | Status                                                |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [0001](0001-uri-handler-navigation-only.md)                                               | A `vscode://` handler for navigation only, never for authorization                                   | accepted, reversible                                  |
| [0002](0002-mcp-oauth-uses-the-loopback-callback.md)                                      | MCP server OAuth returns to the loopback callback, not the URI handler                               | accepted                                              |
| [0003](0003-permission-modes-under-an-organization-ceiling.md)                            | Permission modes are user choices under an organization ceiling                                      | accepted                                              |
| [0004](0004-goal-declared-flagship-stages.md)                                             | Goal mode generalizes `runtime.flagship` with goal-declared stages                                   | accepted, 2026-09-30                                  |
| [0005](0005-cross-window-mailbox.md)                                                      | Cross-window messaging is a per-user file mailbox                                                    | accepted, 2026-09-30                                  |
| [0006](0006-plugin-publisher-signatures.md)                                               | Plugin catalog entries carry detached Ed25519 publisher signatures                                   | accepted, 2026-09-30                                  |
| [0007](0007-secure-by-default-plugins-hooks-network.md)                                   | Plugins, hooks and plugin network access are secure by default                                       | accepted, shipped in 1.85.0                           |
| [0008](0008-ship-gate-ci-parity.md)                                                       | `npm run ship` is the only way to main and its gate mirrors CI                                       | accepted, 2026-09-30                                  |
| [0009](0009-akinator-runs-on-every-change.md)                                             | Akinator is vendored and runs on every change, with no command                                       | accepted, 2026-11-28                                  |
| [0010](0010-desktop-computer-use.md)                                                      | Desktop computer use is an opt-in tool in an isolated container                                      | accepted; built, not released                         |
| [0011](0011-one-meter-with-the-web-app.md)                                                | Presence, limits and sign-in follow the web app's one meter                                          | accepted, 2026-11-30                                  |
| [0012](0012-context-meter-reuses-the-compaction-budget.md)                                | The context meter reuses the compaction budget, never a second threshold                             | accepted, 2026-12-05                                  |
| [0013](0013-source-available-licence-and-visible-copyright.md)                            | The licence is Apache 2.0 with the Commons Clause and a visible copyright notice                     | accepted, 2026-12-22                                  |
| [0014](0014-command-sandbox-domain-rules-and-windows-options.md)                          | Sandbox domain rules are enforced by a proxy; Windows waits for a spike                              | rules accepted; Windows is a desk study               |
| [0015](0015-mcp-oauth-discovery-and-dynamic-registration.md)                              | MCP OAuth finds the authorization server and registers its own client                                | accepted, 2026-12-23                                  |
| [0016](0016-a-repository-can-only-narrow-what-the-agent-may-do.md)                        | A repository's files can only narrow what the agent may do                                           | accepted, 2026-12-05 (1.140.0)                        |
| [0017](0017-whatever-spends-sends-or-watches-is-off-until-the-user-turns-it-on.md)        | Whatever spends, sends or watches is off until the user turns it on                                  | accepted, 2026-12-23 (1.147.0)                        |
| [0018](0018-read-only-ssh-uses-named-looks-and-contract-checks-send-only-get-and-head.md) | Read-only SSH uses named looks; contract checks send only GET and HEAD                               | accepted, 2026-12-05 (1.140.0)                        |
| [0019](0019-approvals-show-the-real-effect-and-protected-files-always-ask.md)             | Approvals show the real effect, protected files always ask, git is asked about its own configuration | accepted, 2026-12-05 (1.140.0)                        |
| [0020](0020-a-workspace-search-answers-within-a-time-limit-with-what-it-found.md)         | A workspace search answers within a time limit with what it found                                    | accepted, 2026-12-23 (1.148.0)                        |
| [0021](0021-database-reads-run-in-a-read-only-session-on-the-server.md)                   | Database reads run in a read-only session on the server                                              | accepted, 2026-12-23 (1.148.0)                        |
| [0022](0022-the-context-meter-shows-what-the-window-holds-not-what-every-step-sent.md)    | The context meter shows what the window holds, not what every step sent                              | accepted, 2026-12-23 (1.148.0)                        |
| [0023](0023-connect-a-platform-shows-what-it-will-run-and-says-what-was-not-tested.md)    | Connect a Platform shows what it will save and says what was not tested                              | accepted, 2026-12-23 (1.147.0)                        |
| [0024](0024-private-files-keep-the-agents-own-file-tools-away.md)                         | Private files keep the agent's own file tools away, and say what they cannot stop                    | accepted, 2026-12-23 (1.147.0)                        |
| [0025](0025-bypass-permissions-is-a-user-only-mode-under-the-organization-ceiling.md)     | Bypass permissions is a user-only mode under the organization ceiling                                | accepted, 2026-12-29 (1.171.0)                        |
| [0026](0026-web-research-and-creation-tools-are-on-by-default.md)                         | Web research is Automatic and creation tools are on by default                                       | accepted, 2026-12-29 (1.178.0); replaces part of 0017 |
| [0027](0027-approvals-ask-less-and-paid-media-always-asks.md)                             | Plain reads and web search run; paid media always asks                                               | accepted, 2026-12-30 (1.178.0)                        |
| [0028](0028-the-panel-sends-page-numbers-never-commands.md)                               | Panel pages send numbers, never command names                                                        | accepted, 2026-12-30 (1.178.0)                        |
| [0029](0029-every-new-chat-opens-with-the-progress-board.md)                              | Every new chat or window opens with the progress board                                               | accepted, 2026-12-30                                  |
| [0030](0030-links-in-answers-are-opened-by-the-host.md)                                   | A link in an answer holds no address the panel can follow; the host opens it                         | accepted, 2026-12-30 (1.184.0)                        |
| [0031](0031-stored-attachments-are-read-on-the-host.md)                                   | Sources and files of an answer are read on the host, and a chart is data                             | accepted, 2026-12-30 (1.185.0)                        |
| [0032](0032-outside-reading-is-asked-for-only-after-the-conversation-is-marked.md)        | Outside reading is asked for only after the conversation is marked                                   | accepted, 2026-12-30                                  |

Write a new ADR when a change fixes a boundary, a protocol, a security
posture or a deliberate trade-off that a later reader would otherwise undo.
Write it only when a source states the reason; otherwise record the
decision in the wiki's decisions page and mark the missing reason with the
gap marker.
