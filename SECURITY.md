# Security policy

## Supported versions

Security fixes are provided for the latest published minor version.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Use GitHub private
vulnerability reporting for this repository. Include affected versions,
reproduction steps, impact, and any safe proof of concept. Do not include real
credentials, provider keys, tokens, user content, or production data.

Maintainers will acknowledge a complete report as soon as practical, validate
the issue, coordinate a fix, and publish an advisory when users can safely
upgrade.

## Security invariants

- Passwords are never persisted.
- Access and refresh tokens live only in VS Code `SecretStorage`.
- Non-loopback backends require HTTPS.
- No secret-bearing settings are contributed.
- Logs and backend error text are redacted.
- Workspace content is treated as untrusted data in model prompts.
- Secret-like paths, `.env`, `.git`, dependencies, outputs, and ignored paths
  are excluded from context.
- Workspace Trust gates collection and modification.
- Every edit is path-validated, previewed, explicitly approved, trust-checked,
  and atomically applied.
- Webview messages are allowlisted and validated; its CSP denies everything by
  default and allows only nonce-bound local scripts.
- Backend responses are runtime-validated before use.

Since 2026-12-05 a repository's settings and files only narrow (approval mode, hooks, private routing,
exclusions, sub-agent files), and process and MCP approvals show what will run or the call is refused.

See [docs/SECURITY.md](docs/SECURITY.md) for the threat model.

## Controls added in 1.81.0 to 1.83.0

- MCP servers, plugins and marketplaces are untrusted content: stdio servers
  start only in a trusted workspace, every MCP tool call asks, plugin archives
  are sha256-pinned and path-contained, and organization or project policy can
  only narrow (allow/deny lists, marketplace allowlist).
- MCP OAuth uses PKCE and the loopback callback; tokens live in `SecretStorage`.
- Remote commands and runner prompt jobs run without a shell, under a read-only
  allowlist or a category policy, with local approval.
- Published artifacts are scrubbed and re-scanned for secrets; a surviving
  credential blocks the publish.
- Zero data retention refuses uploads, artifact publishing and sharing on this
  machine before any request is sent.
- The command sandbox never silently downgrades: a named mechanism the host
  lacks stops the command.
- Telemetry is opt-in; custom OTLP headers are stored in `SecretStorage`.

Details and known gaps: [docs/THREAT_MODEL_RUNTIME_V2.md](docs/THREAT_MODEL_RUNTIME_V2.md).

## Controls added in 1.140.0 to 1.148.0

- A repository can only narrow what the agent may do; it cannot loosen the approval mode, switch on a spending helper or
  add a hook ([ADR 0016](docs/adr/0016-a-repository-can-only-narrow-what-the-agent-may-do.md)).
- Anything that spends allowance, sends data out or watches your work is off until you turn it on
  ([ADR 0017](docs/adr/0017-whatever-spends-sends-or-watches-is-off-until-the-user-turns-it-on.md)).
- Approval cards show the real effect, and writes to protected files always ask, in every mode
  ([ADR 0019](docs/adr/0019-approvals-show-the-real-effect-and-protected-files-always-ask.md)).
- Database reads run in a read-only session on the server on PostgreSQL, CockroachDB, MySQL and MariaDB, Oracle and SQLite
  ([ADR 0021](docs/adr/0021-database-reads-run-in-a-read-only-session-on-the-server.md)).
- Private files stay away from the agent's own file tools
  ([ADR 0024](docs/adr/0024-private-files-keep-the-agents-own-file-tools-away.md)).
- Desktop control is built but switched off for everyone until its security tests have run
  ([ADR 0010](docs/adr/0010-desktop-computer-use.md)).
