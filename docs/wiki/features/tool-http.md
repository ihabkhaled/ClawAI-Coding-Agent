# http.request tool

> The agent can call your project's own API to test it and read the status, headers and body, with secrets hidden.

## Business why

- Testing an API is part of finishing a feature. 1.96.0: "the agent can call your project's own API to test it."
- It is also an outbound network path, so it is closed by default: "With no host the tool does not exist" ([TOOLS](../../TOOLS.md)).
- _Unknown - ask the owner and record the answer._ (No document says which customer need drove this tool.)

## Product why

- Problem: an agent that wrote an endpoint cannot prove it works without calling it.
- Users: developers testing their own services; CI runs.
- How it shows up:
  - CLI: `--http-allow-host <host>` (repeatable) and `--allow-tools http,http-write`.
  - SDK: `permissions.httpAllowHosts`.
  - VS Code: setting `clawAI.tools.httpAllowHosts` (default empty list, machine scope: only your own user settings count), off until you list hosts (1.99.0).
  - A guide skill is at `skills/test-an-api-with-http-request/SKILL.md`.
- Acceptance criteria: a request that changes data (`POST`, `PUT`, `PATCH`, `DELETE`) "is asked about first in every permission mode" (1.96.0).

## How it works

- Single operation `request {method, url, headers?, json? | body?, timeoutMs?, followRedirects?, expectStatus?, save?, maxBodyChars?}`.
- Grants: GET and HEAD are `http`; POST, PUT, PATCH, DELETE are `http-write`.
- Host rules (`src/sdk/http-host-rules.ts`): nothing reachable by default; no port means 80 and 443; `*.example.com` matches subdomains only; a bare `*` is refused; private addresses only when named; link-local and cloud-metadata addresses and names never reachable; reserved and other [non-public addresses](../../SECURITY.md#which-addresses-count-as-inside) count as private; every redirect hop re-checked (5 at most).
- Limits: request body 256 KB; response read up to 256 KB; `bodyText` cut at 8,000 characters (HTML 1,500; `maxBodyChars` up to 24,000); default timeout 15 s, maximum 60 s.
- Secrets: `Authorization`, `Cookie` and token-shaped values show as `[REDACTED]`. `save {"tok": "accessToken"}` keeps a token the model can spend as `{{tok}}` but never read (`src/sdk/http-tool-vault.ts`). No cookies kept. TLS verification always on; a local CA needs `NODE_EXTRA_CA_CERTS` or `node --use-system-ca`.
- A URL with embedded credentials is refused.
- The connection goes only to the judged address, and the peer is compared before the first byte is written. In the editor under `http.proxySupport` `override` or `fallback`, a configured proxy carries the request: every check runs first, nothing is pinned. Under `on`, and on the command line, the tool connects directly ([behind a proxy](../../SECURITY.md#behind-a-proxy)).
- The web-request tool "now loads only when it is used" (1.98.0).
- Limits live in `src/sdk/http-tool.constants.ts`. Key files: `src/sdk/http-tool*.ts`, `src/sdk/http-address.ts`, `src/infrastructure/http-request-tool-executor.ts` (panel). The tool talks to the hosts you list, not to the ClawAI backend.

## Decisions

- Allowlist only, no default hosts. Alternative rejected: allow-all with a deny list.
- Redact auth and tokens in results, and offer a vault (8 entries of 8 to 4,096 characters) so the model can use a token without reading it.
- Re-check every redirect hop and bound redirects to 5.
- TLS verification is never switched off; a local CA must be trusted explicitly.
- Plan agents must stay inside the run's own host list ([ORCHESTRATION](../../ORCHESTRATION.md), `http` field).
- `http-write` operations are asked about in every mode so a data-changing call is always seen.

## History

- 2026-10-02: HTTP requests added to the CLI and SDK (1.96.0): `feat(sdk): browser, http, plan, watch, shell, gates, knowledge, vision and agent tools`.
- 2026-10-02: security hardening of tool guards (1.99.0); permission table and tool profiles.
- 2026-10-02: VS Code setting `clawAI.tools.httpAllowHosts` (1.99.0).

- 2026-11-30: SSRF hardening. Before: documentation, protocol, local-use NAT64, translated and unassigned IPv6 answers counted as public; Oracle, EKS, Google IPv6 metadata and Alibaba carried in IPv6 could open for a listed host. After: one range table, and metadata names refused before resolving. `tests/unit/ssrf-address-hardening.test.ts`.
- 2026-11-30 (1.138.0): the editor's proxy. Requested by the owner as a follow-up to 1.137.0. Business why: a write that happened must not be reported as refused, or it is sent twice. Product why: the tool failed on every request a company proxy carried. Technical why: the sender compared the peer when the answer arrived, and behind a proxy the peer is the proxy. Before (from 1.96.0 in the SDK and CLI sender, 1.99.0 in the editor, to 1.137.0): under `override` or `fallback` the proxy delivered the request, over HTTPS to the real server, and the tool answered "The peer is not the approved address"; a direct connection that went elsewhere was refused only after the request was written; an unreachable proxy's password reached the model (VS Code 1.106.0). After: proxied requests work, unpinned, after the same local checks; a wrong peer is refused before the first byte; the proxy list is redacted. Rejected: refusing proxied requests (over HTTPS the editor has opened the tunnel before the extension learns a proxy is used); leaving out `agent: false` (it would change the command line under `NODE_USE_ENV_PROXY` and the editor under `on`). Tests: `http-tool-proxy.test.ts` (nine of its fourteen cases failed on the 1.137.0 code), `hostile-text-speed.test.ts`; by hand under the proxy module of VS Code 1.106.0 in plain Node: 1.96.0, 1.136.0, 1.137.0 and the fix.

## Tests and evidence

- `tests/unit/http-tool.test.ts`: request, result and vault behaviour.
- `tests/unit/http-tool-adversarial.test.ts`: hostile inputs. `http-tool-hosts.test.ts`, `http-tool-permissions.test.ts`, `http-port-hint.test.ts`.
- `tests/unit/http-tool-proxy.test.ts`: behind a stand-in for the editor's proxy patch, and a direct connection that must write nothing.
- `tests/unit/new-tools-permission-matrix.test.ts`, `new-tools-scripted-run.test.ts`, `new-tools-toolkit-integration.test.ts`: the 1.96.0 tool set together.
- Live proof: not stated for `http.request` against a live service. [LIVE_TOOL_SCENARIOS](../../LIVE_TOOL_SCENARIOS.md) exists; this page did not confirm it covers HTTP.

## Known gaps and risks

- Local services with a private CA need extra setup.
- Redaction is pattern based; a secret in an unusual shape could show.
- Body limits make big responses partial.
- A request the editor's proxy carries is not pinned: the proxy has to refuse inside addresses. A listed local name or private address goes to the proxy unless the editor bypasses it (`http.noProxy`).
- Not tried in a real editor window or against a real company proxy.

## Open questions

- GAP: Should an admin be able to set allowed hosts at organization level?
- GAP: Cookie jar support for session-based APIs is not planned in the docs.
- GAP: Who set the 256 KB request and response limits?
- GAP: Is there a live proof run recorded for this tool?

## Review when

- A limit in `src/sdk/http-tool.constants.ts`, the host rules in `src/sdk/http-host-rules.ts` or the setting `clawAI.tools.httpAllowHosts` changes.
- The proxy handling described under "How it works" changes.

Last verified: 2026-12-24 against version 1.148.0.
