# ADR 0007: plugins, hooks and plugin network access are secure by default

- Status: accepted. The defaults shipped in 1.85.0 (CHANGELOG 1.85.0); updated 2026-12-24 from "in progress in the working tree on 2026-09-30"
- Date: 2026-09-30
- Relates to: `docs/THREAT_MODEL_RUNTIME_V2.md`, `docs/SECURITY.md`,
  `docs/RULES.md` rule 15 (workspace content is untrusted)
- Code in progress: `src/core/plugin-hook-approval.ts`,
  `src/core/private-address.ts`, `src/core/git-hardening.ts`,
  `src/infrastructure/plugin-network-guard.ts`, plus plugin store and download
  changes. This ADR records the decisions; check `git log` for what has landed.

## Context

Plugins can carry hooks (commands run around agent events), MCP servers and
agents, and are fetched from URLs and git repositories. A repository can ship a
plugin directory, and a marketplace URL is user- or repository-supplied text.
Each is a path from untrusted content to code execution or an internal-network
request.

## Decisions

1. **Workspace plugins are off by default.** Plugins found in the opened
   repository do nothing until the user enables workspace plugins, and only in a
   trusted workspace. Opening a repository must never run its code.
2. **Hooks require approval bound to a digest.** Each hook is shown as the line
   a person reads (command and arguments). Approval is recorded against a digest
   of those commands; a changed command yields a different digest, so an
   approval cannot outlive what was approved. Unapproved hooks do not run.
3. **Plugin fetches refuse private addresses.** Downloads and marketplace
   fetches resolve the host and refuse loopback, link-local, private, unspecified
   and metadata-service ranges, including IPv4-mapped IPv6, and re-check after
   redirects, so a public name cannot point at an internal service.
4. **Git is neutralised when cloning plugin sources.** Clones run with
   configuration that disables hooks, filters and credential prompts, and never
   inherit the user's global git configuration, so a hostile repository cannot
   execute anything at clone time.
5. **Failure is closed.** A guard that cannot decide refuses.

## Consequences

- Enabling workspace plugins or approving a hook is friction; that is the price
  of the boundary, and each is one explicit, reviewable action.
- Users who host marketplaces on a private network are refused by default; an
  allowlist in organization policy is the intended escape hatch, decided
  separately.
- DNS rebinding between check and connect is narrowed by re-checking the
  connected address, not eliminated. This is recorded as a residual risk.
- Correction, 2026-11-30: plugin downloads and git clones do not re-check the
  connected address. Each hop is resolved and checked before it is requested,
  and the request resolves the name again. The ranges now live in
  `src/core/network-address.constants.ts` (see
  [SECURITY](../SECURITY.md#which-addresses-count-as-inside)).
- Update, 2026-11-30 (1.137.0): the connection is now pinned. Downloads connect only
  to the checked addresses on every hop, and git goes through the egress proxy, which
  judges and dials; a clone that cannot be held to it does not run. What a proxy
  carries is not pinned (see [SECURITY](../SECURITY.md#how-a-connection-is-pinned)).
- Update, 2026-11-30 (1.138.0): a download address is now requested only as the https
  URL rebuilt from its parse. `http.request` follows the same proxy rule as the other
  requests and compares the peer before it writes (see
  [SECURITY](../SECURITY.md#behind-a-proxy)).
- Correction, 2026-11-30 (1.139.0): under Node's environment proxy the connection was
  not always pinned, because a pinned request was handed to `fetch` on a guess about
  `NO_PROXY`. The route is now decided and carried out by the extension (see
  [SECURITY](../SECURITY.md#nodes-environment-proxy)).
