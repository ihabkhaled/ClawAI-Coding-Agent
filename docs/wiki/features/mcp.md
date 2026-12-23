# MCP servers

> The agent can call tools from Model Context Protocol servers (local programs or remote HTTP servers), with an approval for every call.

## Business why

- The parity program set the goal that the ClawAI agent must code "the way Claude Code does" ([HANDOVER](../../parity/HANDOVER.md), section 1). Feature F079 (MCP servers with OAuth) and F054 (managed MCP allow and deny lists) are two of the 108 rows of that program ([audit F056-F087](../../parity/AUDIT_F056_F087.md), [audit F032-F055](../../parity/AUDIT_F032_F055.md)).
- Organizations can allow or block servers centrally, so a team can adopt MCP without every member choosing freely ([CHANGELOG](../../../CHANGELOG.md), 1.83.0).
- What this is worth in revenue, retention or plan terms: _Unknown - ask the owner and record the answer._

## Product why

- User problem: a developer wants the agent to reach tools that live outside the editor (a database helper, an issue tracker, an internal API) without the extension shipping each integration.
- Who: developers using the panel, developers using the headless CLI and the SDK, and organization admins who need a say.
- How it shows up:
  - `<workspace>/.clawai/mcp.json` in a project and the `clawAI.mcpServers` setting (default `{}`, application scope) for user-level servers. A user server wins a name clash. The file's schema is `schemas/clawai-mcp.schema.json`.
  - One runtime tool, `runtime.mcp`, with `servers`, `tools` and `call`.
  - Plugin-declared servers appear in the Plugins view ([plugins-hooks](plugins-hooks.md)).
  - CLI: `--mcp-config`, and `--mcp-login <server>` to sign in to an OAuth server ([headless-cli](headless-cli.md)).
  - A server that needs a personal access token instead of OAuth: [MCP servers that sign in with a token](mcp-tokens.md) (**Save MCP Server Token (Advanced Setup)**, `clawAI.saveMcpToken`).
- Acceptance criteria found in the docs:
  - Every list and every call asks first (policy class R3), in every approval mode.
  - A local server starts only in a trusted workspace, and its `cwd` stays inside it.
  - A remote URL must be `https`; `http` is accepted only for localhost, `127.0.0.1` and `[::1]`.
  - Config may not carry `Authorization` or `Cookie` headers.
  - Tokens never appear in settings, files, logs or tool results.

## How it works

Key files:

- `src/core/mcp/mcp-config.ts`, `mcp-protocol.ts`, `json-rpc.ts`, `mcp-tool-definition.ts`: config schema, protocol, JSON-RPC framing.
- `src/core/mcp/mcp-server-policy.ts`, `mcp-policy-classification.ts`: allow and deny globs by `name`, `command` and `url`.
- `src/core/mcp/mcp-oauth.ts`, `src/services/mcp-oauth-service.ts`: OAuth with PKCE. Discovery, registration and scopes: `src/core/mcp/mcp-oauth-*.ts`, `src/services/mcp-oauth-service-*.ts`.
- `src/infrastructure/mcp/mcp-client.ts`, `mcp-stdio-transport.ts`, `mcp-http-transport.ts`, `mcp-pinned-fetch.ts`, `mcp-oauth-endpoint-guard.ts`, `mcp-connection-factory.ts`: the client and its two transports.
- `src/services/mcp-server-registry.ts`, `mcp-registration.ts`: the registry that joins workspace, user and plugin servers.
- `src/infrastructure/mcp-tool-executor.ts`: the runtime tool.
- `src/headless/mcp/*`: CLI sign-in (`mcp-login-service.ts`, `mcp-loopback.ts`, `mcp-token-file.ts`).

Flow:

1. The registry reads `<workspace>/.clawai/mcp.json`, `clawAI.mcpServers` and plugin servers, then applies the policy. Refused servers are listed with their reason by `runtime.mcp servers` and are never started.
2. The model calls `runtime.mcp tools` or `call`. The approval broker asks the user.
3. The client connects over stdio or streamable HTTP, speaks protocol revision `2025-06-18` (it also accepts `2025-03-26` and `2024-11-05`), and lists or calls tools.
4. On a 401 from a remote server, after the call was approved, the OAuth flow runs once (refresh, else full authorization). A second 401 is final. Without `oauth.clientId` the authorization server is discovered and registers the agent ([ADR 0015](../../adr/0015-mcp-oauth-discovery-and-dynamic-registration.md)).
5. Before the browser opens, a question names the sign-in host. A "no" ends the sign-in.
6. On a 403 that names missing scopes the editor asks the user, signs in again and repeats the request once.

Limits (`src/core/mcp/mcp.constants.ts`):

| Limit                          | Value                                         |
| ------------------------------ | --------------------------------------------- |
| Config file                    | 128,000 bytes, 32 servers, name 64 characters |
| Initialize and list timeout    | 20 s each                                     |
| Call timeout                   | 120 s default, 600 s maximum                  |
| Tools per server               | 500 (10 list pages)                           |
| One message                    | 8 MiB                                         |
| Result text shown to the model | 48,000 characters, then a truncation notice   |
| OAuth flow timeout             | 5 minutes, 60 s expiry margin                 |
| One OAuth answer               | 256 KiB, 30 s                                 |
| Scopes                         | 50 per sign-in, 20 new ones per question      |

Security boundaries:

- OAuth returns to the one-shot loopback callback on `127.0.0.1`, not the `vscode://` handler ([ADR 0002](../../adr/0002-mcp-oauth-uses-the-loopback-callback.md), [ADR 0001](../../adr/0001-uri-handler-navigation-only.md)). The redirect URI is resolved with `vscode.env.asExternalUri` so Remote SSH, Dev Containers and WSL work.
- Tokens live only in SecretStorage under the prefix `clawai.mcp.oauth.`, keyed by server name plus a hash of the server URL, so renaming a URL never sends the old token to a new host.
- Policy: deny wins, a non-empty allow list admits only matches, a malformed block means deny everything. Project policy and organization policy both apply ([THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md)).
- The client advertises no capabilities, so servers can offer tools only.
- Network rules (2026-11-30): a metadata endpoint is no admissible URL; redirects are refused, the session `DELETE` included; OAuth endpoints that a public server's metadata names must be public ([table](../../SECURITY.md#which-addresses-count-as-inside)). A server whose sign-in lives inside the network while the server itself is public needs both endpoints written in its `oauth` configuration.
- Pinned connections (1.137.0): before every request the server's name is resolved, a metadata answer is refused, `http://localhost` must resolve to loopback only, and the request connects only to those answers (`mcp-pinned-fetch.ts`). Metadata and token requests are pinned the same way. Behind a proxy the proxy resolves the name ([pinning](../../SECURITY.md#how-a-connection-is-pinned)).

## Decisions

- OAuth uses the loopback callback, not the URI handler. Why: ADR 0001 forbids any code or token passing through `vscode://`. Rejected: the URI handler suggested by the parity pack. ([ADR 0002](../../adr/0002-mcp-oauth-uses-the-loopback-callback.md))
- Every list and call asks (R3). Why: a server's tool result and tool list are untrusted. Rejected: per-server blanket allow. ([THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md))
- No `Authorization` or `Cookie` in config. Why: a token in `<workspace>/.clawai/mcp.json` is a token in a repository. ([ADR 0002](../../adr/0002-mcp-oauth-uses-the-loopback-callback.md))
- The OAuth client id is optional since 2026-12-23 (before: required, because dynamic registration was not built). A registered client is stored per server URL and issuer, with its secret in SecretStorage only. Rejected: configured endpoints without a client id, and a fixed callback port. ([ADR 0015](../../adr/0015-mcp-oauth-discovery-and-dynamic-registration.md))
- Remote forwarding: the loopback callback is exposed through VS Code managed forwarding on remote hosts ([CHANGELOG](../../../CHANGELOG.md), 1.91.0).

## History

- 2026-09-29: ADR 0002 accepted; MCP client with OAuth ships in 1.82.0 (commit "finish 33 parity features and release 1.82.0"). Before: no `mcp` code in `src/`. After: `runtime.mcp` over stdio and HTTP, config from `<workspace>/.clawai/mcp.json` and `clawAI.mcpServers`.
- 2026-09-30: 1.83.0 adds organization allow and deny (`mcpServers`) and plugin servers join the registry under the same rules.
- 2026-09-30: 1.84.0 CLI mode can load MCP servers (`--mcp-config`) and resume conversations.
- 2026-09-30: 1.85.0 CLI can sign in to OAuth MCP servers.
- 2026-10-01: 1.91.0 sign-in and MCP OAuth work on Remote SSH and other remote hosts through managed forwarding (commit "forward remote loopback callbacks through VS Code").
- 2026-11-30: 1.139.0, under Node's environment proxy an MCP or OAuth request is either sent to the proxy on purpose or pinned and direct, and a server on `localhost` is never sent to the proxy (before, its token went there over plain http unless `NO_PROXY` listed it). See [Node's environment proxy](../../SECURITY.md#nodes-environment-proxy). Tests: `env-proxy-rebinding.test.ts`, `node-env-proxy.test.ts`.
- 2026-11-30: 1.138.0, plain http to a name with no answer is refused. Before: the loopback check passed on an empty list, so such a request could only have left through a proxy; configuration could not reach this, because it allows plain http to `localhost`, `127.0.0.1` and `[::1]` only. Test: `ssrf-probe-and-oauth.test.ts`.
- 2026-11-30: 1.137.0 pins MCP and OAuth connections, requested by the owner. Business why: a bearer or refresh token must only reach the server it was meant for. Product why: the user's own servers, inside the network too, keep working. Technical why: the HTTP transport resolved nothing, OAuth requests resolved a name again after judging it, and "is this server inside?" was answered by a second lookup, so a public server could look inside while its endpoints were judged. After: one lookup per request, judged and pinned; the server is judged by the lookup its metadata came from; the token endpoint is judged again before the secret is sent. Rejected: holding a server to its first answer for the whole session (a VPN that changes DNS would break a documented allowance). Tests: `dns-rebinding.test.ts`, `pinned-fetch.test.ts`.
- Version 1.99.0 (date _Unknown - ask the owner and record the answer._): everything that can reach a website, run a script or start another agent is asked about in every approval mode (changelog 1.99.0).

- 2026-11-30: SSRF hardening. Before: a public server's metadata could name `http://127.0.0.1:<port>` or a private `https` address as the token endpoint, and the extension posted to it; the session `DELETE` followed redirects. `tests/unit/ssrf-probe-and-oauth.test.ts`.

## Change 2026-12-23: sign-in without a client id

- Before: `oauth.clientId` was required, so most hosted servers could not be connected. After: `"oauth": {}` is enough
  when the provider registers clients.
- How it fails: an error before the browser opens when the provider offers no registration, no PKCE with S256, or
  metadata of another issuer; an error before the code is sent when `iss` is wrong. Nothing is stored in these cases.
- Security: every address is judged and pinned, no redirect is followed, a refresh token goes only to its own issuer,
  and the sign-in host and any new scopes need a "yes" in a modal. Details: [ADR 0015](../../adr/0015-mcp-oauth-discovery-and-dynamic-registration.md).
- Optional `oauth` settings for a provider where you create the app yourself: `authorizationEndpoint` and `tokenEndpoint`
  (Google, Microsoft: their metadata breaks the issuer rule), `clientSecretRequired: true` (you are asked in a password
  box; the secret is never a setting), and `callbackPort` (register `http://127.0.0.1:<port>/auth/callback`).
- A client secret can be entered in the editor only, not in the CLI. Disconnecting the platform removes it, and so does a
  refusal by the provider. For a server typed into the settings by hand there is no remove command.
- Tests (in `tests/unit/`): `mcp-oauth-discovery.test.ts`, `mcp-oauth-registration.test.ts`, `mcp-oauth-client-secret.test.ts`, written with fakes.
- Not verified: any real provider (Google, Microsoft Entra with the `resource` parameter, Slack, Asana), a real editor window, Remote SSH.

## Change 2026-12-05: the card shows what starts

- Why: the card showed only the server name, and the configuration was read again after approval.
- After (`runtime.mcp` `tools` and `call`, editor): origin; for stdio the resolved command, folder, quoted arguments with
  recognised secrets masked, and environment variable names; for HTTP the URL and header names. A SHA-256 of the
  configuration binds the approval; after a change the server is not used. A description too long for the card refuses.
- Not covered: edits to the program or script itself, variable values, SDK approval callbacks. Checked at adapter level,
  not by opening a card.
- Tests (in `tests/unit/`): `mcp-approval-binding.test.ts`, `mcp-registration-approval.test.ts`.
- Requested by the owner (coding agent wave, 2026-12-05). Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Tests and evidence

Unit tests (`tests/unit/`): `mcp-oauth-discovery.test.ts`, `mcp-oauth-registration.test.ts`, `mcp-oauth-client-secret.test.ts`, `mcp-approval-binding.test.ts`, `mcp-registration-approval.test.ts`, `ssrf-probe-and-oauth.test.ts`, `dns-rebinding.test.ts`, `pinned-fetch.test.ts`, `env-proxy-rebinding.test.ts`, `node-env-proxy.test.ts`, `mcp-core.test.ts` (protocol and config), `mcp-http-transport.test.ts`, `mcp-stdio-transport.test.ts`, `mcp-pending-requests.test.ts`, `mcp-oauth-service.test.ts`, `mcp-login.test.ts` (CLI sign-in), `mcp-registration-config.test.ts`, `mcp-registration-plugins.test.ts`, `mcp-server-registry.test.ts`, `mcp-toolkit.test.ts` (SDK), `security-mcp-channel-sandbox.test.ts`.

Live proof status, as the docs state it ([ROADMAP](../../ROADMAP.md), [TESTING](../../TESTING.md)):

- Real MCP servers are not exercised by `npm run check`. A claim about them needs the host lane or a manual run recorded in a delivery report.
- The organization `mcpServers` route is covered by mocked-fetch tests only, not by a live lane.

## Known gaps and risks

- No Client ID Metadata Document, which the MCP specification now prefers to dynamic registration: it needs a file hosted at a public ClawAI address. Providers that accept only that still need a `clientId`.
- Only the first authorization server a resource lists is used. The CLI and SDK cannot grant more scopes after a 403.
- Tools only: no resources, prompts, sampling, roots or elicitation.
- Doc conflict to resolve: [ADR 0002](../../adr/0002-mcp-oauth-uses-the-loopback-callback.md) says the backend did not yet emit `mcpServers`; the F054 audit row says agent-service serves it as of 1.83.0. Check the backend before relying on either.
- An old or failing organization policy fetch fails open (the policy can only tighten), so a missing policy means no organization limit.
- Local Windows runs of native binaries can be blocked by Smart App Control, which affects tests only.

## Open questions

- _Unknown - ask the owner and record the answer._ Business value of MCP to paid plans.
- _Unknown - ask the owner and record the answer._ Should claw-ai.co host a client metadata document for the agent?
- _Unknown - ask the owner and record the answer._ Which MCP servers are recommended or vetted for ClawAI customers?

## Review when

- `src/core/mcp/mcp.constants.ts` or `src/core/mcp/mcp-oauth.constants.ts` changes a limit, the protocol revision or the config path.
- A command, setting or CLI flag for MCP is added, renamed or changes its default (also update [mcp-tokens](mcp-tokens.md) and [headless-cli](headless-cli.md)).

Last verified: 2026-12-24 against version 1.148.0.
