# Architecture decision records

One file per decision, numbered, never renumbered. A decision that is replaced
gets a new ADR that says what it supersedes; the old one keeps its text.

| ADR                                                              | Decision                                                                         | Status                                  |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------- |
| [0001](0001-uri-handler-navigation-only.md)                      | A `vscode://` handler for navigation only, never for authorization               | accepted, reversible                    |
| [0002](0002-mcp-oauth-uses-the-loopback-callback.md)             | MCP server OAuth returns to the loopback callback, not the URI handler           | accepted                                |
| [0003](0003-permission-modes-under-an-organization-ceiling.md)   | Permission modes are user choices under an organization ceiling                  | accepted                                |
| [0004](0004-goal-declared-flagship-stages.md)                    | Goal mode generalizes `runtime.flagship` with goal-declared stages               | accepted, 2026-09-30                    |
| [0005](0005-cross-window-mailbox.md)                             | Cross-window messaging is a per-user file mailbox                                | accepted, 2026-09-30                    |
| [0006](0006-plugin-publisher-signatures.md)                      | Plugin catalog entries carry detached Ed25519 publisher signatures               | accepted, 2026-09-30                    |
| [0007](0007-secure-by-default-plugins-hooks-network.md)          | Plugins, hooks and plugin network access are secure by default                   | accepted, in progress                   |
| [0008](0008-ship-gate-ci-parity.md)                              | `npm run ship` is the only way to main and its gate mirrors CI                   | accepted, 2026-09-30                    |
| [0009](0009-akinator-runs-on-every-change.md)                    | Akinator is vendored and runs on every change, with no command                   | accepted, 2026-11-28                    |
| [0010](0010-desktop-computer-use.md)                             | Desktop computer use is an opt-in tool in an isolated container                  | accepted, not built                     |
| [0011](0011-one-meter-with-the-web-app.md)                       | Presence, limits and sign-in follow the web app's one meter                      | accepted, 2026-11-30                    |
| [0012](0012-context-meter-reuses-the-compaction-budget.md)       | The context meter reuses the compaction budget, never a second threshold         | accepted, 2026-12-05                    |
| [0013](0013-source-available-licence-and-visible-copyright.md)   | The licence is Apache 2.0 with the Commons Clause and a visible copyright notice | accepted, 2026-12-22                    |
| [0014](0014-command-sandbox-domain-rules-and-windows-options.md) | Sandbox domain rules are enforced by a proxy; Windows waits for a spike          | rules accepted; Windows is a desk study |
| [0015](0015-mcp-oauth-discovery-and-dynamic-registration.md)     | MCP OAuth finds the authorization server and registers its own client            | accepted, 2026-12-23                    |

Write a new ADR when a change fixes a boundary, a protocol, a security
posture or a deliberate trade-off that a later reader would otherwise undo.
