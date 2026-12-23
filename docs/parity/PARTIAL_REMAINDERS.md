# Partial features: what is left and who must change it

Pass over the 11 partial rows against the code at 1.86.0. Everything achievable
in this repository alone is done (F095 workspace fit; F108 metrics were already
shipped and the audit text was stale). Each remainder below needs a ClawAI
backend change or a product decision; nothing here can be finished client-side.

Updated 2026-11-28 (1.122.0): F067 is SHIPPED and leaves this list (ten rows
remain). F030 now has an accepted design and is still not built.

Updated 2026-11-29: F081 is SHIPPED and leaves this list (nine rows remain).

Updated 2026-12-24 (1.148.0): still nine rows (F030, F093, F095, F097, F098, F099, F100, F101, F108). F030 changed from "not built" to "built, off". The command line and SDK now carry the 2026-12-05 tools.

**F030 Computer use. Built, switched off.** Browser click, type, scroll, observe and screenshot-to-vision ship. The owner decided on 2026-11-28 to design desktop-wide input as an opt-in, approval-gated tool that runs in a dedicated container, never on the user's own desktop ([ADR 0010](../adr/0010-desktop-computer-use.md), design and threat model in [docs/plans/2026-11-28-desktop-computer-use.md](../plans/2026-11-28-desktop-computer-use.md)). The tool is built (`src/services/features/desktop-screen-feature.ts`), and the constant `DESKTOP_SCREEN_RELEASED` in `src/core/desktop-screen.constants.ts` is `false`, so no user can reach it. The release lead turns it on only after the 55-case abuse list passes; until then the extension adds no OS-level input.

**F067 Panel placement. SHIPPED in 1.122.0 (no longer open).** The owner raised `engines.vscode` from `^1.98.0` to `^1.106.0` on 2026-11-28, accepting that users on VS Code 1.98 to 1.105 stop receiving updates. The `clawAISecondary` container is declared under `viewsContainers.secondarySidebar`, empty by default so today's placement is unchanged; `ClawAI: Move Chat to Secondary Side Bar` moves the chat view into it and `ClawAI: Move Chat to Primary Side Bar` moves it back. Editor chat tabs still reopen in the last-used column. Evidence: `tests/vscode-e2e/side-bar-placement.e2e.ts` passed on VS Code 1.106.0 and 1.148.0 (2026-11-28), [CHANGELOG 1.122.0](../../CHANGELOG.md), [AUDIT_F056_F087](AUDIT_F056_F087.md) row F067.

**F081 Plugin marketplaces. SHIPPED (no longer open).** agent-service serves the validated `allowedPluginMarketplaces` list (ClawAI ADR-235), deployed 2026-11-29 with ClawAI 1.252.0. The client narrows to it and verifies signatures. Not checked in production. Separate follow-ups: no web screen sets the list, the server does not serve `trustedPluginPublishers`, and its limits (20 entries of 512 characters) are stricter than the client's (100 of 2048).

**F093 Automatic prompt caching.** The backend is SHIPPED (monorepo ADR-153; tool-carrying agent turns cached since 2026-11-01, per-model admin switch default OFF). Extension work: the extension now parses and accumulates `cacheCreationPromptTokens` (receipt and session ledger, optional). Display shipped in 1.111.0 (tooltip, usage dialog 'Cache write' column, Runtime V2 `cacheWriteTokens`), tested with fixtures only. Still open: live proof against a backend with the switch ON.

**F095 Resume cloud sessions.** chat-service `createThread` must accept a workspace or repository reference, and a resume route must return the runner's capability manifest, so the client can reconcile tools and approvals on resume (only the workspace fit is checked client-side).

**F097 Mobile app integration.** Needs a native mobile client and a mobile-scoped device capability (a narrower token class in auth-service). Nothing in the extension can consume the pairing credential.

**F098 Cloud coding sessions.** agent-service needs hosted runner provisioning, repository clone and teardown, and a repository-backed session entity. The current sandbox runner is a worker-thread dry run.

**F099 Routines.** agent-service scheduler needs cron expressions and repository-event triggers (webhook to routine) and per-routine secret isolation. The extension parses cron expressions for scheduled tasks (`src/core/cron-expression.ts`, `scheduled-task-cron.ts`); whether the routine route accepts a cron field is not confirmed in this repository.

**F100 Self-hosted runners.** agent-service needs runner registration with attestation (signed version and platform report at heartbeat), placement, process isolation, an update channel and an organization policy table.

**F101 Desktop, JetBrains, Slack, GitHub, GitLab.** JetBrains and Desktop are separate products. The remaining integrations need the runtime-v2 run contract exposed to non-VS-Code clients.

**F108 OpenTelemetry and team analytics.** auth-service must return provider cost at settlement and runtime events must carry it; the client already exports cost when `costMicros` is present.

## Backend finding: a run with memory off still read stored text (fixed and checked live 2026-10-01)

Two server paths ignored the thread's memory-off flag. First, `ChatContextGatewayManager` never passed `useMemory` or `useContext` (ClawAI commit `b467fb257`). Second, cross-thread retrieval still read other threads' messages, because `useMemory: false` only cleared the memory block while `useCrossThreadContext` defaulted to on; that leaked a marker from other conversations on about one run in three (ClawAI commit `7cad90ffc`). Checked live after both fixes: six identical runs on a memory-off thread all answered `NO-MEMORY`, and the gateway log showed `memories=0 crossThread=0` for each. With `--use-memory` the stored marker is still returned.

## 2026-12-05 wave (not parity rows)

Built, wired in the editor (and since 2026-12-23 in the command line and SDK), unit tested, never run live: read-only SSH (`ssh.read`), contract checks
(`workspace.contract`) and file-defined sub-agents. Parent ledger T-07, T-09 and T-10 stay short of VERIFIED. Open:
live proof. The row counts above were not recounted.

Review when: a parity row changes state, or a backend route named above ships.

Last verified 2026-12-24.
