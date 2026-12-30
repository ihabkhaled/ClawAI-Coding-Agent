# Roadmap

What this answers: what shipped, what is open and what is only proposed, at version 1.148.0. The per-capability status is in the [requirements register](wiki/requirements/README.md). Nothing here is a promise of a date.

## How the project got here

- **0.1:** secure sign-in, streaming chat and history, entitlement-aware AUTO, manual, compare and judge, bounded context receipts and the `.clawai` folder, reviewed atomic edits with undo, localized and accessible views, and the coverage, security, extension-host and VSIX gates.
- **0.40 to 0.64:** Runtime V2 with guarded tools, browser, planning, services, durable runs, evidence, enterprise policy and migration.
- **0.65 to 1.84:** the parity program (108 rows). It finished at 1.84.0 with the cross-window mailbox ([ADR 0005](adr/0005-cross-window-mailbox.md)).
- **1.85 to 1.139:** secure defaults, the command line and SDK, release automation, opt-in tools, documents, audio and video, the wiki, Cloud as the default server.
- **1.140 to 1.148:** repositories can only narrow what the agent may do, the licence, and the bulk feature release (49 registered features). See the [timeline](wiki/history/timeline.md).

## Status at 1.148.0 (2026-12-24)

Recounted from the four audits (`docs/parity/AUDIT_*.md`) with the method in `docs/parity/HANDOVER.md`: **99 of 108 rows done, 9 partial**, none missing, blocked or in conflict. Recount before quoting a number.

| Row                        | Blocked on | What is left                                                                                                                                                                                                       |
| -------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F030 Computer use          | owner      | Released and on by default since 1.161.0 ([ADR 0010](adr/0010-desktop-computer-use.md)). Not usable by a normal user yet: publish and pin the desktop image, then an admin turns `agent.desktopControlAllowed` on. |
| F093 Prompt caching        | extension  | Backend shipped. Parsing and display done. Left: live proof with the per-model cache switch on (default off).                                                                                                      |
| F095 Resume cloud sessions | backend    | Workspace or repository on thread creation and runner capability reconciliation.                                                                                                                                   |
| F097 Mobile                | product    | A native app that uses the pairing credential. QR and link are done.                                                                                                                                               |
| F098 Cloud sessions        | backend    | Hosted runners, cloning, teardown. Handoff and stop are done.                                                                                                                                                      |
| F099 Routines              | backend    | Backend cron and repository-event triggers; secret isolation. Prompt routines and client cron parsing are done.                                                                                                    |
| F100 Runners               | backend    | Process isolation, attestation, an update channel, organization policy.                                                                                                                                            |
| F101 Integrations          | product    | JetBrains and a desktop app are separate products, not started. GitHub, GitLab and Slack are done.                                                                                                                 |
| F108 Telemetry             | backend    | Provider cost in runtime events (auth-service returns no cost at settlement).                                                                                                                                      |

F067 (panel placement, 1.122.0) and F081 (plugin marketplaces, 2026-11-29) are done and left this table.

## Open next, in order

1. **Live proof.** Run the bulk-release features, read-only SSH, contract checks and sub-agent files against real servers. They are unit tested only ([risks](wiki/risks/README.md)).
2. **F030:** publish the desktop image, pin its digest, turn the server setting on ([desktop control](wiki/features/desktop-screen.md)).
3. **F093:** live proof of the cache-write display.
4. **F108:** one backend field.
5. **Old chat engine:** close the ten cases in the [check list](plans/2026-11-29-legacy-chat-retirement-checklist.md); `clawAI.chat.useRuntimeV2` is on by default from 1.153.0; the old engine and the switch go one release later.
6. **Defaults that are off:** inline Tab completion (experimental) and CodeLens ship switched off until tested live (owner decision, 2026-12-24). The command sandbox is on by default since 1.150.0.

## Owner decisions of 2026-12-24 on what comes next

- **Screen control** is released on by default once all 55 misuse tests pass. Done in 1.161.0 after the CI gate passed on `9400a996`.
- **One chat engine.** All chat moves to Runtime V2. The old engine is removed only after many checks prove that nothing uses it.
- **Self-healing** also prepares fixes. A prepared fix is never pushed before a person has reviewed it.
- **Later:** cloud sessions, mobile, JetBrains and desktop apps.

## Decided, not built (2026-12-30)

The remainders of the new design and the open regression findings are listed in the
[requirements register](wiki/requirements/README.md#decided-or-designed-not-built-2026-12-30).

## Proposals, never approved

- The [2026-12-05 feature backlog](plans/2026-12-05-feature-backlog.md): 19 items: 15 are done, items 9, 17 and 18 are partial and 19 is built but off (see the register).
- The three December competitor reports in `docs/parity/competitors-2026-12-*.md`: each lists items "we do not have"; those not in the register as done are missing and unapproved.
- From the older candidate list, not built: signed Marketplace releases with release provenance, remote and virtual workspace test expansion, backend device authorization (waits on a backend route).

## Not yet proven

- The 2026-09-30 backend routes (rewind, active-run, artifacts, prompt routines, runner credentials, usage breakdown, policy guardrails) are covered by mocked-fetch tests, not by a live lane. `npm run check:live` drives its own tool implementations, not the extension's executors.
- Sandbox mechanisms on real Linux, macOS and Docker hosts, real MCP servers, Jupyter kernels and `gh` flows have unit coverage of the pure logic only.
- Older-backend behavior for rewind and deferred-tool loading is unverified ([API_CONTRACTS](API_CONTRACTS.md)); the client has no 404 fallback for them.

Roadmap items do not weaken current trust or approval boundaries and need verified backend contracts before work starts.

Review when: a release closes or opens a parity row, the owner approves a proposal, or a default changes.

Last verified 2026-12-24 against version 1.148.0.
