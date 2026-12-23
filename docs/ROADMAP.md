# Roadmap

## Shipped in 0.1

- secure account/session integration;
- streaming chat and history;
- entitlement-aware AUTO/manual/compare/judge model UX;
- bounded context receipts and `.clawai`;
- reviewed atomic edit workflows with undo;
- localized, accessible VS Code surfaces;
- coverage, security, extension-host, and VSIX gates.

## Runtime release train

- **0.40.0 release candidate:** consolidated model-neutral Runtime V2 studio,
  including guarded tools, targets, browser, planning, services, durable runs,
  evidence, enterprise policy, migration, and GA documentation.
- **0.41+ backlog:** only evidence-backed follow-ups discovered by the final
  cross-platform UAT and installed-VSIX verification; no unverified marketing
  commitments.

## Candidate next increments

- backend-provided device authorization when the ClawAI auth service exposes it;
- richer structured judge scorecards and comparison visualization;
- diagnostic/code-action context adapters;
- explicit per-request context picker and token estimator;
- conversation search and pinning;
- signed Marketplace releases and automated release provenance;
- remote/virtual workspace UAT expansion.

Roadmap items do not weaken current trust or approval boundaries and require
verified backend contracts before implementation.

## Status at 1.84.0 (2026-09-30)

Recounting the four audits (`docs/parity/AUDIT_*.md`) with the `awk` in
`docs/parity/HANDOVER.md` gives **97 SHIPPED and 11 PARTIAL, of 108 rows**; no
row is MISSING, BLOCKED or in CONFLICT. The 1.83.0 count (96 shipped, 1
narrowed) is superseded: F010 cross-window messaging shipped in 1.84.0
([ADR 0005](adr/0005-cross-window-mailbox.md)). Recount before quoting a number.

Delivered since 0.40: 1.81.0 (scheduler, session worktrees, agent mailbox,
background commands, notebook execution, artifact prepare, browser
coordinates, saved workflows), 1.82.0 (MCP with OAuth, plugins, SDK and
headless CLI, rewind, deferred tools, sandbox, PRs and review, remote and
channels, OTLP, zero retention client half), 1.83.0 (twenty gaps and their
backend halves: yield, screenshots to vision models, artifacts route, server
zero retention, organization guardrails, Plugins view and git marketplaces,
SDK types, active-run resume, prompt routines and runner credentials, usage
views, goal stages, gateway headers) and 1.84.0 (cross-window mailbox, plugin
publisher signatures, pairing QR, cloud-session handoff and stop, PDF read by
page, ship-gate hardening, [ADR 0008](adr/0008-ship-gate-ci-parity.md)).

### Still open (the 9 rows not SHIPPED, recounted 2026-11-29)

F067 Panel placement left this table in 1.122.0 (SHIPPED): the engine floor is now `^1.106` and the chat can live in the
Secondary Side Bar (owner decision 2026-11-28).

F081 Plugin marketplaces left it on 2026-11-29 (SHIPPED): ClawAI 1.252.0 is deployed with the validated
organization allowlist (ClawAI ADR-235). The field had been served since 2026-10-01; this table was stale about that.
Not checked in production, and no web screen sets the list. Recount: 99 SHIPPED, 9 PARTIAL.

| Row                        | Blocked on | What is left                                                                                                                                                                                                                               |
| -------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F030 Computer use          | extension  | Designed, ADR 0010 accepted, not built ([plan](plans/2026-11-28-desktop-computer-use.md)). Browser click, type, scroll, observe and screenshots to vision models are done.                                                                 |
| F093 Prompt caching        | extension  | Backend shipped (ADR-153). Parsing done in 1.110.0; display (panel token tooltip, usage dialog 'Cache write' column) and Runtime V2 `cacheWriteTokens` done in 1.111.0. Left: live proof with the per-model cache switch ON (default OFF). |
| F095 Resume cloud sessions | backend    | Runner-hosted resume: workspace or repository on `createThread`, capability reconciliation.                                                                                                                                                |
| F097 Mobile                | product    | A native app that uses the pairing credential. QR and link are done.                                                                                                                                                                       |
| F098 Cloud sessions        | backend    | Hosted runners, cloning, teardown. Handoff and stop are done.                                                                                                                                                                              |
| F099 Routines              | backend    | Cron and repository-event triggers; secrets isolation. Prompt routines are done.                                                                                                                                                           |
| F100 Runners               | backend    | Process isolation, attestation, an update channel, organization policy.                                                                                                                                                                    |
| F101 Integrations          | product    | JetBrains and Desktop are separate products, not started. GitHub, GitLab and Slack are done.                                                                                                                                               |
| F108 Telemetry             | backend    | Cost in runtime events (auth-service returns no cost at settlement).                                                                                                                                                                       |

### Next increments, in order

1. F093: live proof of the cache-write display against a backend with the per-model switch ON (display and Runtime V2 field shipped in 1.111.0, fixtures only).
2. F108: one backend field.
3. F030: the decision is made (2026-11-28, [ADR 0010](adr/0010-desktop-computer-use.md): an
   opt-in, approval-gated tool in a dedicated container). Next is the recorded spike, then the
   build, behind a flag, gated by the abuse-case list. F067 shipped in 1.122.0.
4. Publish JSON Schemas for `clawai-plugin.json` and `clawai-marketplace.json`
   (none exist).
5. Land the defaults in
   [ADR 0007](adr/0007-secure-by-default-plugins-hooks-network.md), in progress
   in the working tree on 2026-09-30.

### Not yet proven

- The 2026-09-30 backend routes (rewind, active-run, artifacts, prompt
  routines, runner credentials, usage breakdown, policy guardrails) are covered
  by mocked-fetch tests here, not by a live lane. `npm run check:live` drives
  its own tool implementations, not the extension's executors.
- Sandbox mechanisms on real Linux, macOS and Docker hosts, real MCP servers,
  Jupyter kernels and `gh` flows have unit coverage of the pure logic only.
- Older-backend behavior for rewind and deferred-tool loading is unverified
  (see API_CONTRACTS.md); the client has no 404 fallback for them.

## Candidate next increments, 2026-12-05

A ranked proposal, not approved: [plans/2026-12-05-feature-backlog.md](plans/2026-12-05-feature-backlog.md). From the same
wave: live proof for `ssh.read`, `workspace.contract` and sub-agent files (their command-line surfaces are built). Protected
write paths and the reliability gaps H-02 and H-04 are done; H-03 is done except continuing the interrupted run itself.
