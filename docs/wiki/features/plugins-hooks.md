# Plugins, marketplaces and hooks

> Users can install bundles of skills, commands, hooks, MCP servers and agents from marketplaces, and run their own commands at points of an agent run, all under approval and signature rules.

## Business why

- Plugins and hooks are rows F078 (Hooks), F080 (Plugin GUI) and F081 (Plugin marketplaces) of the 108-row Claude parity program ([audit F056-F087](../../parity/AUDIT_F056_F087.md), [HANDOVER](../../parity/HANDOVER.md)).
- Organizations get a say over which marketplaces and publishers are allowed (`allowedPluginMarketplaces`, `trustedPluginPublishers`), which is what lets a company allow extensions at all ([ADR 0006](../../adr/0006-plugin-publisher-signatures.md)).
- Revenue or plan value of the plugin ecosystem: _Unknown - ask the owner and record the answer._

## Product why

- User problem: share a team's agent setup (skills, slash commands, output styles, hooks, MCP servers, sub-agent presets) as one installable unit, and run checks or notifications around a run.
- Who: developers, team leads who publish a catalog, organization admins.
- How it shows up:
  - Commands: **Manage Plugins** (`clawAI.managePlugins`), **Browse Plugin Marketplaces** (`clawAI.browsePluginMarketplaces`), **Enable Plugin** (`clawAI.enablePlugin`), **Disable Plugin** (`clawAI.disablePlugin`), **Uninstall Plugin** (`clawAI.uninstallPlugin`), **Refresh Plugins** (`clawAI.refreshPlugins`).
  - The **Plugins** view (`clawAI.plugins`) with enable, disable and uninstall, a signed or unsigned badge.
  - Settings: `clawAI.pluginMarketplaces` (list, default empty, application scope), `clawAI.trustedPluginPublishers` (publisher id to public key, default empty, application scope), `clawAI.pluginSignaturePolicy` (`off`, `warn`, `require`; default `warn`; application scope), `clawAI.allowPrivatePluginSources` (default `false`, machine scope), `clawAI.hooks` (list, default empty, machine scope).
  - A plugin is a folder with `clawai-plugin.json`; a catalog is `clawai-marketplace.json`.
- Acceptance criteria in the docs:
  - A plugin found in an opened repository does nothing until the user enables workspace plugins, and only in a trusted workspace ([ADR 0007](../../adr/0007-secure-by-default-plugins-hooks-network.md)).
  - A plugin hook runs only after approval bound to a digest of its commands; a changed command needs approval again.
  - A hook never starts without the policy having allowed the tool call first.

## How it works

Key files:

- Manifest and paths: `src/core/plugin-manifest.ts`, `src/core/plugin-manifest.schema.ts`, `src/core/plugin-manifest.constants.ts`, `src/core/plugin-path.ts`.
- Marketplaces: `src/core/plugin-marketplace.ts`, `src/core/plugin-marketplace-policy.ts`, `src/core/plugin-git-marketplace.ts`, `src/services/plugin-marketplace-service.ts`.
- Signatures: `src/core/plugin-signature.ts`, `src/core/plugin-signature-policy.ts`, `scripts/sign-plugin-catalog.mjs`.
- Install and network: `src/services/plugin-store.ts`, `src/infrastructure/plugin-download.ts`, `src/infrastructure/plugin-archive.ts`, `src/infrastructure/plugin-git-clone.ts`, `src/infrastructure/plugin-git-pinning.ts`, `src/infrastructure/plugin-git-command.ts`, `src/infrastructure/plugin-network-guard.ts`, `src/core/private-address.ts`, `src/core/git-hardening.ts`.
- Plugin contributions: `src/core/plugin-mcp.ts` (servers), `src/core/plugin-agents.ts` (sub-agent presets), `src/services/plugin-skill-source.ts`.
- Hooks: `src/core/lifecycle-hook.ts`, `src/services/lifecycle-hook-service.ts`, `src/infrastructure/vscode-hook-runner.ts`, `src/core/plugin-hook-approval.ts`, `src/services/workspace-plugins.ts` (the store for user and workspace plugins).
- UI: `src/views/plugin-tree-provider.ts`, `src/services/register-plugin-commands.ts`.

Plugin rules (from [THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md)):

- Manifest at most 64 KB, strict schema. At most 500 files, 10 MiB, depth 8.
- Every contributed path is a contained relative path: forward slashes, no drive letter, no leading slash, no `..`.
- A plugin never starts a process itself. Its MCP servers are only declared; the MCP client starts them under MCP policy ([mcp](mcp.md)). Plugin hooks use the lifecycle-hook schema, at most 20.
- Profile-side state (`plugin-state.json`, `plugin-provenance.json`) keeps switches and signer; nothing is written into the repository.

Marketplace rules:

- Every catalog entry pins a `sha256`; a mismatch refuses the install.
- Sources: an https `.zip`, a catalog-relative path, a local folder, or `git+https://...#ref` (shallow clone through the bounded runner, no shell, `GIT_TERMINAL_PROMPT=0`, 120 s timeout, 64 KB output cap, fresh on every open).
- Signature: detached Ed25519 over the canonical JSON of `name`, `publisher`, `sha256`, `source`, `version`. Verdicts `signed`, `unsigned`, `unknown-publisher`, `invalid`. Default policy is `warn`.
- Private, loopback, link-local and metadata addresses are refused, including after a redirect, unless `allowPrivatePluginSources` is on. The list is [one table](../../SECURITY.md#which-addresses-count-as-inside). Downloads and git clones connect only to a checked address ([pinning, and behind a proxy](../../SECURITY.md#how-a-connection-is-pinned)).

Hooks:

- Events (the `clawAI.hooks` enum has ten; all ten fire): `run-start`, `run-end`, `before-tool`, `after-tool`, `approval-requested`, `interrupt`, `before-compaction`, `sub-agent-start`, `sub-agent-end`, `model-switch`. `run-start` and `run-end` are announced without waiting, once per request, in the Runtime V2 and the legacy path (`src/services/run-lifecycle-watch.ts`); a goal-mode turn goes through the same queue. Optional `toolGlob`.
- `blocking` counts for `before-tool`, `approval-requested` and `sub-agent-start`. Timeout 10 s; a blocking hook that fails, hangs or cannot start refuses. Up to 50 hooks in settings.
- `after-tool` runs once per batch of calls to the same tool, plus at most one trailing run, and only after a call that succeeded. Stop ends it. A command that fails or times out is reported to the agent in the tool result, with its exit code and the last 2,000 characters of output.
- Configured in VS Code settings (`clawAI.hooks`), not in `.clawai`, so that cloning a repository cannot run code.

## Decisions

- Hooks live in settings, not `.clawai`. Why: a hook runs a command and project config may only tighten. Rejected: reading hooks from workspace content. ([audit F078](../../parity/AUDIT_F056_F087.md))
- Detached Ed25519 publisher signatures over a fixed canonical text; default `warn`. Why: a hash proves the download matches the catalog, not who wrote the entry. Rejected: `require` as default (would break existing unsigned marketplaces). ([ADR 0006](../../adr/0006-plugin-publisher-signatures.md))
- Secure by default: workspace plugins off, hooks approved by digest, private addresses refused, git neutralized, fail closed. Rejected: automatic enablement of repository plugins. ([ADR 0007](../../adr/0007-secure-by-default-plugins-hooks-network.md))
- Organization list replaces the user's trusted keys; a project list may only narrow ([ADR 0006](../../adr/0006-plugin-publisher-signatures.md)).

## History

- 2026-09-10: lifecycle hooks ship (1.9.0, commit "lifecycle hooks, configured where they cannot be a supply chain (F078)"). Before: none. After: four events, tool globs, blocking flag.
- 2026-09-29: plugins and plugin marketplaces ship in 1.82.0.
- 2026-09-30: 1.83.0 adds the Plugins view, plugin MCP servers and agents, git marketplaces and the organization allowlist.
- 2026-09-30: 1.84.0 adds publisher signatures ([ADR 0006](../../adr/0006-plugin-publisher-signatures.md)).
- 2026-09-30: 1.85.0 secure defaults: project plugins stay off until approved, hooks are approved again when commands change, plugin downloads refuse private addresses, git cannot run hidden repository settings.
- 2026-10-01: the ClawAI server starts serving `allowedPluginMarketplaces`, with only a length check.
- 2026-11-29: ClawAI 1.252.0 is deployed with validation (ADR-235: allowed URL forms, no credentials or hidden
  characters, at most 20 entries). Checked on the local stack, not in production. F081 is SHIPPED. No extension change.

- 2026-11-30: SSRF hardening. Before: reserved IPv4 blocks, much of IPv6 (documentation, `2001::/23`, local-use NAT64, `fec0::/10`, translated), names such as `.lan` and `metadata.goog`, and a resolver answer that was not an address all passed. After: all refused. `tests/unit/ssrf-address-hardening.test.ts`.
- 2026-11-30 (1.138.0), after CodeQL reported `js/insecure-download` on the shared transport: no download could use plain http (every hop was already refused unless it began `https://`), and the reported source was a test that proves the refusal. `downloadBytes` now hands the transport only the https URL rebuilt from its parse (`httpsAddress`), so what is requested is what was checked. Tests: `plugin-download-failures`.
- 2026-11-30 (1.137.0), requested by the owner after the review recorded the gap. Business why: installing a plugin must not be a way to read a user's network. Product why: the private-source refusal should hold against a hostile DNS server. Technical why: the check resolved a name and the request resolved it again. Before: downloads and clones could be steered inside by changing the answer in between. After: downloads are pinned on every hop; git goes through the browsers' egress proxy and is not run when it cannot be held to it; LFS downloads are skipped for a pinned clone. A proxy from the user's git configuration is kept, unpinned. Rejected: `http.curloptResolve` (git 2.37, one host and port, misses rewrites); chaining our proxy to a company proxy (it would have to speak the company's authentication). Tests: `dns-rebinding`, `dns-rebinding-git` (real git), `plugin-git-clone`.

## Change 2026-12-05: hooks from user settings only

Before: `clawAI.hooks` was read with `get` (resource scope), so a repository's hooks ran on every agent event without
approval, against rule 20 and this page. After: `globalValue` only, machine scope, in `restrictedConfigurations`; project
hooks are ignored. Why: a cloned repository must not run programs. Test: `repository-settings-boundary`.
Requested by the owner (coding agent wave, 2026-12-05). Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Change 2026-12-23: more hook events

- What: six new events (approval requested, interrupt, before compaction, sub-agent start and end, model switch), and one line of JSON on the hook's standard input.
- Business why: item 13 of the [feature backlog](../../plans/2026-12-05-feature-backlog.md). Product why: people want a notification when the agent waits or stops, and a guard in front of approvals and sub-agents. Technical why: the payload and decision code existed since 2026-12-05 with no caller.
- Before: only the tool events fired, a hook got no input, and a blocking hook that hung or crashed let the call through. After: a blocking hook that hangs or crashes refuses, for `before-tool` too. This reverses "a timeout is silence": a guard that can be passed by making it crash is not a guard.
- Where: `src/core/lifecycle-hook-block.ts` (decision), `src/core/lifecycle-hook-input.ts` (input), `src/services/hooked-sub-agent-executor.ts`, `src/services/run-lifecycle-watch.ts` (interrupt, fallback model), `src/services/features/lifecycle-events-feature.ts` (model picker), `src/services/runtime-studio-helpers.ts` (approval), `src/services/conversation-compaction.ts`.
- How it fails: an informing hook that fails is written to the ClawAI output log and nothing else changes. `before-compaction` is waited for, up to 10 s a hook, then compaction goes on. A refused approval shows a warning and no card.
- Security: hooks come from user settings or an approved plugin only, and never run in an untrusted workspace. A passing hook grants nothing; the user is still asked. Input is redacted and each text is cut at 500 characters; no prompt, command, path or task text is included.
- Limits: approvals outside the tool policy (git commit, browser site, pull request, elevation) and agent questions do not fire `approval-requested`. A run resumed after a restart does not fire `interrupt`. A sub-agent that is retried fires its events once per attempt. The run journal records a hook's refusal of an approval as a denial by the user. `interrupt` reports `user` for every cancel, sign-out and folder change included. The CLI and SDK have no lifecycle hooks, so nothing changed there.
- NOT verified: the tests were written but not run when this was written, and nothing was tried in a real editor.

## Tests and evidence

Unit tests (all under `tests/unit/`): `plugin-manifest.test.ts`, `plugin-marketplace.test.ts`, `plugin-marketplace-service.test.ts`, `organization-marketplace-allowlist.test.ts`, `plugin-signature.test.ts`, `plugin-signature-install.test.ts`, `plugin-store.test.ts`, `plugin-commands.test.ts`, `plugin-download-failures.test.ts`, `plugin-git-clone.test.ts`, `dns-rebinding.test.ts`, `dns-rebinding-git.test.ts`, `plugin-network-guard.test.ts`, `plugin-hook-approval.test.ts`, `lifecycle-hook.test.ts`, `lifecycle-hook-service.test.ts`, `lifecycle-hook-events.test.ts`, `lifecycle-events-feature.test.ts`, `approval-requested-hook.test.ts`, `hooked-sub-agent-executor.test.ts`, `run-lifecycle-watch.test.ts`, `conversation-compaction-hook.test.ts`, `vscode-hook-runner.test.ts`, `mcp-registration-plugins.test.ts`. A fixture plugin lives in `tests/fixtures/workspace/.clawai/plugins/qa-fixture/`.

Host proof: 1.79.0 records that hooks are asserted to be parsed (a valid one survives, a malformed one is refused) in the real extension host ([CHANGELOG](../../../CHANGELOG.md), 1.79.0).

Not proven: signature code was uncommitted when the threat model was written and the doc says to verify before relying on it ([THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md), known gaps). The same file notes JSON Schemas for `clawai-plugin.json` and `clawai-marketplace.json` do not exist ([ROADMAP](../../ROADMAP.md)).

## Known gaps and risks

- The server serves only the marketplace list: it does not serve `trustedPluginPublishers`, and no ClawAI web screen sets the list. F081 itself is SHIPPED ([PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md)).
- Default `warn` means an unsigned plugin installs with a warning.
- No revocation list or key rotation protocol; rotate by changing the trusted key.
- No published JSON Schemas for the manifest or the catalog.
- A private-network marketplace is refused by default; the intended escape is an organization allowlist, "decided separately" ([ADR 0007](../../adr/0007-secure-by-default-plugins-hooks-network.md)).
- [ADR 0007](../../adr/0007-secure-by-default-plugins-hooks-network.md) is now marked accepted (defaults shipped in 1.85.0); the [ROADMAP](../../ROADMAP.md) still says "in progress", which is stale.

## Open questions

- _Unknown - ask the owner and record the answer._ Is there an official ClawAI marketplace and who publishes to it?
- _Unknown - ask the owner and record the answer._ When should the default signature policy move from `warn` to `require`?
- _Unknown - ask the owner and record the answer._ Business value of plugins for paid plans.

## Review when

- A plugin or hook command, a `clawAI.pluginMarketplaces` / `clawAI.trustedPluginPublishers` / `clawAI.pluginSignaturePolicy` / `clawAI.allowPrivatePluginSources` / `clawAI.hooks` setting, or a hook event is added, renamed or changes its default.
- A limit in `src/core/plugin-manifest.constants.ts` or `src/core/lifecycle-hook.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.

## Change 2026-12-24: run-start and run-end fire

- What: `run-start` and `run-end` now fire. Before, the setting accepted them and nothing ran them.
- Where: `RunLifecycleWatch.started()` / `finished()` in `src/services/run-lifecycle-watch.ts`, wired in `src/services/studio-request.ts` (Runtime V2) and `src/services/run-queued-agent.ts` (legacy path). Announced through `announceLifecycleEvent`, never awaited, errors swallowed.
- Rules: `run-end` fires once, only after `run-start`, for completed, failed, cancelled, blocked, budget and thrown endings. An ending that is not a completion also fires `interrupt` first. Advisory only: a hook cannot stop a run that has begun or ended.
- Proof: `tests/unit/run-hooks-every-ending.test.ts` drives the real `LifecycleHookService` with a fake command runner; `tests/unit/hook-events-have-callers.test.ts` fails when a declared event has no caller.
- Limits: a request that fails before the watch exists (attachment upload) fires neither. A resumed run after a restart fires neither.
