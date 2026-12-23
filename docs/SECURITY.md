# Threat model and controls

## Protected assets

- ClawAI access/refresh tokens and account passwords;
- source code and proprietary workspace context;
- provider/model entitlement and quota data;
- file-system integrity;
- backend and webview trust boundaries.

## Threats

### Credential disclosure

Passwords stay in the ClawAI web app. Browser authorization uses PKCE, exact
state validation, and a one-shot `127.0.0.1` callback. Tokens use
origin-scoped `SecretStorage`; exchanged candidate credentials remain staged
until profile validation and attempt-ownership checks succeed. The legacy
origin-agnostic credential is discarded instead of attributed by guesswork.
URLs reject embedded credentials. Non-local HTTP is rejected. Logger and
backend errors redact bearers, query parameters, secret keys, and assignment
syntax.

### Prompt injection and context exfiltration

Workspace files are labeled as untrusted data. Collection is opt-in through a
command/context mode, bounded, and receipt-producing. `.git`, dependencies,
outputs, `.env`, and credential-like paths are denied. User ignore rules can
add exclusions but cannot remove built-in denials.

### Untrusted attachments

Composer attachments are untrusted input. The webview rejects oversized
batches before reading their bytes, while the extension host independently
validates the count, canonical Base64 representation, decoded size, filename,
and MIME allowlist before any upload.

Attachment filenames are screened against the same credential-name policy that
denies `.env`, key material and credential-shaped names to context collection
and to every tool. The extension host is the boundary and refuses them whatever
the webview did; the webview repeats the check only so the refusal can name the
file instead of reporting a generic invalid request. Because the predicate is
shared, a name that code merely implements — `password-reset.controller.ts` — is
still attachable, and a name that stores credentials — `passwords.csv` — is not.
The screen is on the name, not the bytes: it stops an accidental sweep in a
multi-select or a folder drop, and it is not a defence against a user who is
determined to paste a secret into the composer. Files are uploaded only when their queued
request starts and only backend file IDs enter chat contracts. Attachment bytes
are never written to webview persistence. The backend validates filenames and
media signatures, keeps video payloads binary, and routes video only to a
provider path that declares native support.

### Malicious model edits

The edit plan is strict and bounded to 50 files and one megabyte per file.
Absolute paths, traversal, VCS metadata, environment files, and credential-like
targets are rejected. Approvals are rendered inside the workbench. Trust is
checked both before preview and immediately before atomic apply. The selected
workspace root is frozen for the reviewed batch, local targets and command
working paths are canonicalized to reject symlink escapes, and scope changes
cancel queued work and pending approvals. Preview reads unsaved editor content;
apply compares the current before-state with the reviewed one and requires a new
review after any intervening change.

In Manual mode, approving routine workspace access once stores only a boolean
grant in VS Code's global state (`globalState`, key `clawAI.routineAccessApproval.v2.<selected folder>`, so it is per workspace folder). It covers non-sensitive context
collection and proposal generation for that workspace across reloads. It does
not authorize commands, and it never weakens Workspace Trust, secret
exclusions, path validation, command validation, or atomic apply. Full Access
applies validated file changes automatically after its one-time confirmation;
development commands remain an explicit approval boundary.

### Malicious model commands

Command plans are optional, bounded, and require an explicit in-extension
review even in Full Access. Executables use a development-tool allowlist.
Inline interpreter programs, outside-workspace arguments, shell chaining,
redirection, substitution, environment expansion, privilege tools, destructive
utilities, and mutating Git commands are rejected. Working directories must be
safe relative workspace paths; assignment-form and canonical filesystem paths
must remain inside the frozen workspace. Commands run in a visible VS Code task
terminal and are cancellable.

### Webview injection

Inbound messages use a discriminated Zod union with length and cardinality
limits. CSP uses `default-src 'none'`, a fresh cryptographic nonce, and
extension-local assets. Dynamic content is rendered with DOM text nodes and
`textContent`; it is never assigned to `innerHTML`.

### Backend compromise or drift

Runtime negotiation is authenticated, bodyless, response-bounded, and schema
validated. Capability discovery is descriptive and cannot authorize an
effect. Workspace Trust, canonical roots, account/workspace/target/policy
epochs, and replay identity are enforced locally. Unknown event fields are
rejected; syntactically valid future event names are retained as inert data.
The extension never sends the local manifest, paths, environment variables, or
secrets during negotiation, and never requests or stores hidden reasoning.

Every response is parsed through a narrow runtime schema. Error bodies are
bounded and redacted. Requests have timeouts and cancellation. Proposed
commands are treated as untrusted until strict local validation and the active
permission policy allow them.

### External output folders

An external output folder is not a second source workspace. The user grants it
with the native folder picker and may revoke it from **More settings → Output
folders**. Grants are stored in VS Code's workspace-scoped state and frozen into
each admitted request. Plans address them by an opaque `rootKey` plus a safe
relative path; absolute paths are normalized only when underneath a granted
root. Real-path containment is checked again at preview and apply time.

External roots allow create and update only. They cannot provide model context,
host commands, delete files, or participate in automatic undo. Every external
final diff requires explicit approval, including in Full Access mode.

## Secret scanning

No secret-shaped text may be committed, not even a fake one: a public scanner
cannot tell a test value from a real key, and a flagged fake is handled as an
incident. On 2026-11-28 GitHub secret scanning flagged the fake test value in
`tests/unit/adv-vision.test.ts` as an "OpenAI API key" (alert #1). A gitleaks
scan of every commit found 29 secret-shaped values, all fake fixtures in
`tests/`, none in source, docs or configuration; no real credential was exposed.

- Tests build fake secrets at run time with `tests/helpers/fake-secrets.ts`, so
  the source text never holds a complete secret shape.
- `.github/workflows/security-scan.yml` runs gitleaks (pinned release, checksum
  verified) over the pushed commits on every push and pull request, and over
  the whole history weekly and on demand. `.gitleaks.toml` allows one shape only (test idempotency
  keys, which are request ids); every other finding is fixed in the code.
- The pre-commit hook runs `gitleaks git --pre-commit --staged` when gitleaks
  is installed; `npm run ship` also refuses secret-shaped additions in the
  outgoing diff (`scripts/ship-lib.mjs`, `secretShapedAdditions`).
- GitHub secret scanning and push protection are on for the repository.
- Dependencies: `npm audit --audit-level=moderate` over every dependency (development tools
  included) runs in `.githooks/pre-push` and the Security scan workflow, next to OSV-Scanner
  (pinned, checksum verified). CodeQL default setup and Dependabot alerts and security updates are
  on since 2026-11-28. `npm run security:check` runs the local part and lists open GitHub alerts.
  Its secret scan reads a temporary copy of the files git could commit (tracked, plus new files no
  ignore rule covers). Before 1.129.0 it read the whole folder and failed on downloaded editors in
  `.vscode-test/`; no allowlist was added, so the commit and CI scans are unchanged.
- Every change goes through `skills/secure-every-change/SKILL.md` (`docs/RULES.md` rule 14b).

## The agent browser and your network

A page the agent opens is untrusted code with a network. Both browsers (the editor's `workspace.browser` and the
command-line `browser.page`) are started behind a local egress proxy that every connection must pass, loopback
included: navigation, redirects, subresources, `fetch`, frames, workers and WebSockets. WebRTC is kept from using
unproxied UDP. The proxy resolves each name itself and connects to the address it judged, so a name cannot change
its answer afterwards.

- A private or local address opens only when its `host:port` is allowed. Editor: backend, frontend, the user-level
  `clawAI.browserOrigins`, and a local address the user approved for that browser session
  (`BrowserScope.privateOrigins`). A workspace value never opens a private address: its local entries ask for approval
  once per session, and its public names must resolve to public addresses. An approved public name is never listed.
  Command line: `--browser-allow-host`; write IPv6 with a port as `[address]:port`.
- Accepted risk: a name in your own user settings, and the signed-in backend and frontend, may resolve inside the
  network, because you named them (needed for company DNS). A name you do not control should not be listed there.
- Link-local, cloud metadata, multicast, unspecified and reserved addresses never open, allowed or not (1.129.0;
  before, an allow-listed host could point at them).
- Engines: Playwright's Chromium by default; Firefox and the installed Chrome or Edge on request. Any browser that is not
  Playwright's own Chromium is tested before a page opens: it must fail to reach a listener on this machine and the proxy
  must have seen the attempt, or it is closed (a company proxy policy can redirect an installed browser). WebKit is
  refused: its WebRTC and other direct connections cannot be turned off. The default engine is a user setting only.
- If the proxy cannot start, the browser does not start. A refusal is written to the browser's network log.
- `clawAI.browserOrigins` from an untrusted workspace is ignored (`restrictedConfigurations`).
- Limits: public addresses stay reachable, so a page can still send what it already has to the internet; the editor
  browser does not use a corporate HTTP proxy.

Code: `src/sdk/browser-egress-proxy.ts`, `browser-egress-policy.ts`, `src/infrastructure/browser-session-egress.ts`.
Tests: `browser-egress-policy`, `browser-egress-proxy`, `editor-browser-network-guard`, and the headless
`tests/integration/playwright-browser-driver-real.test.ts` (set `CLAW_REAL_BROWSER=1`; CI does not run it).

## Which addresses count as inside

One table, `src/core/network-address.constants.ts` (a copy of the ClawAI monorepo's: a range added in one belongs
in the other), answers for every guard. Not public: every special-purpose IPv4 range (loopback, private, 100.64/10,
link-local, the documentation, protocol and benchmarking blocks, multicast, reserved); all IPv6 outside `2000::/3`
(so `::/96`, `fec0::/10`, `fc00::/7`, `64:ff9b:1::/48`) and, inside it, `2001::/23`, `2001:db8::/32`, 6to4 and
`3fff::/20`. Only IPv4-mapped and `64:ff9b::/96` addresses are judged by the IPv4 they carry. A resolver answer that
is not an address is not public. As names: `localhost` and its aliases, single labels, and `.localhost`, `.local`,
`.localdomain`, `.internal`, `.intranet`, `.lan`, `.home.arpa`, with or without trailing dots. Cloud metadata and
workload credential endpoints (by address, by any IPv6 form that carries one, or by name) open for no allow rule in
the HTTP tool, either browser, the readiness probe or discovered MCP OAuth endpoints, and are no admissible MCP URL.

| Guard                                                       | Judges                                                                        | Deliberately allowed, and who can write it                                                                                                                                                                                            | Connects to the judged address                                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Browsers (editor, `browser.page`)                           | names and every resolved address                                              | Backend and frontend (machine scope), user-level `clawAI.browserOrigins`, an address the user approved for the session; `--browser-allow-host` / SDK `allowHosts` (operator)                                                          | yes (egress proxy)                                                                 |
| `http.request`                                              | names and every resolved address                                              | Only listed hosts (`clawAI.tools.httpAllowHosts`, user value only; `--http-allow-host`). Inside it: a listed IP, a literal IP URL, or a local name (`.local`, `.localhost`, `.internal`, `.test`, `.lan`, `.home.arpa`, single label) | yes (pinned, peer compared)                                                        |
| Readiness probe (`workspace.browser` wait)                  | the browser's rule                                                            | The same private origins as the browser. Per-session browser approvals do not apply to it. A workspace entry opens nothing inside                                                                                                     | yes (pinned)                                                                       |
| Plugin downloads and git clones                             | names and every resolved address                                              | `clawAI.allowPrivatePluginSources` (machine scope): turns the whole check off, as its description says, link-local included, and with it the pinning                                                                                  | yes (downloads pinned on every hop; git through the egress proxy)                  |
| `workspace.web`                                             | the URL as written, and the final URL                                         | None. The research service fetches, and resolves on its side                                                                                                                                                                          | not applicable                                                                     |
| MCP OAuth metadata, discovered endpoints and token requests | the server's addresses (metadata only); endpoints the server's metadata names | A server that is itself inside (local name or address, or every answer private) may name endpoints inside. Endpoints written in configuration are not judged as public or private                                                     | yes (pinned); the sign-in page is opened by your browser, which resolves it itself |
| MCP server URL                                              | the URL as written, and every resolved address before each request            | `https` to any host but a metadata one, private included; `http` only on `localhost`, `127.0.0.1`, `[::1]`, which must resolve to loopback only. A name that resolves to a metadata address is refused. Redirects are refused         | yes (pinned)                                                                       |

### How a connection is pinned

**DNS rebinding** is a name that answers one address to the check and another to the connection. Every row above
that connects now uses only the addresses its guard judged (the last three kinds since 1.137.0).

- One mechanism (`src/sdk/pinned-connection.ts`): a `lookup` that answers only with the judged addresses, shared by
  `http.request` and by `pinnedFetch` (`pinned-fetch.ts`), which the readiness probe, MCP, MCP OAuth and plugin
  downloads use. Every judged address is offered, so `localhost` can fall back from `::1` to `127.0.0.1`.
- The URL keeps the host name: TLS sends it and checks the certificate against it, and `Host` is unchanged.
- `pinnedFetch` follows no redirect. Plugin downloads follow by hand and judge and pin every hop; the probe reports
  a redirect; MCP and OAuth refuse it.
- The peer is compared before the first byte is written, so a pooled socket, or a patch that drops the `lookup`,
  sends nothing. Pinned requests ask to close the connection and, for https, use their own pool key.
  `http.request` does the same since 1.138.0; before, it compared only when the answer arrived, so the request
  had already been written.
- **git** goes through the same egress proxy as the browsers, judged by the plugin source rule
  (`src/infrastructure/plugin-git-pinning.ts`). git asks for a tunnel by name, the proxy resolves, judges and dials,
  and TLS runs end to end. `http.proxy`, `http.<url>.proxy` and `remote.origin.proxy` are set with `-c` and then
  **read back from git**. No clone happens when the URL after your `url.<base>.insteadOf` is not https, when git's
  proxy configuration cannot be read, or when git would not use the proxy (a URL containing `=` cannot be written
  as `-c`). Only https is allowed (`GIT_ALLOW_PROTOCOL`), redirects are off, and large-file (LFS) downloads are
  skipped. Rejected: `http.curloptResolve`, which needs git 2.37, pins one host and port, and would not cover a
  rewrite or a redirect to another host.

### Behind a proxy

A proxy resolves names itself, so **a request a proxy carries is not pinned**: the proxy is the place that has to
refuse inside addresses. The checks above still run first, on this machine's answers, and still refuse. A refusal
comes before anything is sent; a request is never delivered and then refused.

| Where                                                 | When a proxy carries a request                                                                                                                                                                                                               | Otherwise                                              |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Editor (`http.request`, probe, MCP, OAuth, downloads) | The editor's proxy support covers `node:http`: its `http.proxy` setting, `HTTP(S)_PROXY` or the system proxy, with `http.noProxy`, under `http.proxySupport`. The request goes through as before; TLS is still checked against the host name | pinned                                                 |
| Command line and SDK, all but `http.request`          | Only when Node has its own environment proxy on (`NODE_USE_ENV_PROXY=1` or `--use-env-proxy`) and the rules in [Node's environment proxy](#nodes-environment-proxy) choose it                                                                | pinned (a plain `HTTP(S)_PROXY` is ignored, as before) |
| git clone                                             | Only a proxy in your git configuration (`http.proxy`, `http.<url>.proxy`, `remote.origin.proxy`). git keeps using it, https only, no redirects. The editor's setting and `HTTP(S)_PROXY` never reached this clone and still do not           | pinned                                                 |

For MCP and OAuth, an https name this machine cannot resolve can only go through a proxy: a direct connection has
no approved address and fails (plain http to such a name is refused, since 1.138.0). Plugin sources, the probe and
`http.request` need the name to resolve here, as before.

**`http.request` behind a proxy** (since 1.138.0; from 1.96.0 to 1.137.0 the proxy delivered the request and the
tool then reported "The peer is not the approved address", so a write could happen and be reported as failed):

- The tool names its own agent (`agent: false`). The editor replaces it under `http.proxySupport` `override` (the
  default) and `fallback`, where the proxy applies. Under `on` the tool stays direct and pinned; the other editor
  requests name no agent, so there they use the proxy.
- Only the request's own `proxy` event, raised by the editor's agent before the request gets its socket, lifts the
  peer comparison. A server or a response cannot raise it.
- The host rules, the address checks and the check of every redirect hop run first, as on a direct connection.
- A listed private address or local name goes to the proxy too unless the editor bypasses it: it does for
  `localhost`, `127.0.0.1`, `::1` and `http.noProxy` entries. Add a name there to keep it direct and pinned.
- On the command line and in the SDK under plain Node it connects directly and stays pinned, with
  `NODE_USE_ENV_PROXY` too.

#### Node's environment proxy

Until 1.138.0 the extension's own copy of the `NO_PROXY` rules said whether the proxy would carry a request, and if
so the request went to the platform's `fetch` without its pin. Node reads the list one way in `fetch` and another in
`node:http`, and both change between versions, so `fetch` often connected directly to whatever the name resolved to
by then. **Nothing predicts the runtime now.** Since 1.139.0 the route is decided once and carried out
(`src/sdk/node-env-proxy.ts`); a pinned request is never given to `fetch`.

- **Is it on?** Node's own answer: the proxy variables it gave its global agent. Off means a direct, pinned request:
  no switch, `--no-use-env-proxy`, and a Node that cannot proxy `node:http` (of those tested, 22.13.0 and 24.4.0;
  22.21.0 and 24.5.0 can).
- **Through the proxy:** an agent made for that one request, holding that proxy and no bypass list, so Node has
  nothing left to decide. Node builds the tunnel, signs in with the URL's credentials and checks the certificate
  against the host name. The proxy resolves the name, so nothing is pinned.
- **Otherwise:** direct and pinned, with an agent that has no proxy.
- Either way the request keeps its pinned lookup, which Node does not use to reach the proxy. A wrong route decision
  therefore changes which of the two happens. It cannot unpin a direct connection.

A request is **direct** when any of these holds:

- the host is this machine: `localhost`, a `.localhost` name, `127.0.0.0/8` or `::1`;
- either `NO_PROXY` spelling matches under any Node reading: entries split at commas or white space; a lone `*`
  anywhere; a name with or without a leading `.` or `*.` covers itself and every name under it; trailing dots and
  case are ignored; `host:port` (the default port counts); IPv6 in any spelling; an IPv4 range `a-b`;
- the variable for the protocol is missing (`HTTP_PROXY` is not used for https), its two spellings read differently
  (`node:http` skips an empty lower-case value, `fetch` takes it), or it is not an `http://` or `https://` URL.

No Node reads CIDR blocks or lists split by `;` in `NO_PROXY`, and neither does the extension: such a request goes
through the proxy. A tunnel the proxy refuses is reported without its URL (Node 22.21.0 and 24.5.0 put the password
in their own message), and an abort also closes a tunnel the proxy never answers.

**Who can set the editor's proxy:** you, not a repository. The editor declares `http.proxy`, `http.proxySupport`
and `http.noProxy` with application scope (machine scope in a remote window) and as restricted, and in a local
window its proxy code reads only the user value (read in the 1.106.0 and 1.148.0 builds). The extension adds no
proxy setting and reads none. VS Code 1.106.0 puts a proxy's user name and password into the error for an
unreachable proxy; redaction removes that line's proxy list.

### Plain http

`pinnedFetch` carries http as well as https. Nothing is downloaded over plain http.

| Caller                       | Plain http                                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Plugin and catalog downloads | never, `allowPrivatePluginSources` included: every hop gets only the https address `downloadBytes` parsed and checked |
| MCP, MCP OAuth               | loopback only: the URL must name `localhost`, `127.0.0.1` or `[::1]`, and there must be answers, all of them loopback |
| Readiness probe              | an origin the browser's rule allows: a GET with no credentials, the body cancelled, only the status kept              |

### What stays open

- Anything a proxy carries (above), and the OAuth sign-in page in your browser.
- With `clawAI.allowPrivatePluginSources` on, plugin sources are neither checked nor pinned.
- A configured MCP server may be inside the network, so its name may start pointing inside; what stops a public
  `https` name from reaching an unrelated service there is its certificate.
- The loopback proxy used for a clone accepts any local process while git runs; it opens public addresses only.
- A program that passes its own transport to the SDK's MCP connection replaces the address check with it.

Tests: `dns-rebinding`, `dns-rebinding-git` (real git), `pinned-fetch`, `ssrf-address-hardening`,
`ssrf-probe-and-oauth`, `ssrf-entry-points` (real egress proxy and HTTP sender on loopback), `private-address`,
`http-tool-proxy` (a stand-in for the editor's proxy patch, `tests/helpers/editor-proxy.ts`),
`plugin-download-failures`, `env-proxy-rebinding` (the built request in real Node processes under the environment
proxy, with a name that answers differently afterwards), `node-env-proxy`, and long-input cases in
`hostile-text-speed`. The editor's proxy behaviour was tried by
hand under the proxy module of VS Code 1.106.0 in plain Node (2026-11-30); no test in the repository runs that
module.

## A project never supplies the programs the agent runs

On Windows, a program named without a folder is looked for in the working folder first, and the agent runs tools
with the project as that folder, so a planted `git.exe` or `npx.cmd` was run (fixed in 1.134.0).

- `src/core/executable-lookup-guard.ts` is the first import of every entry point (extension, command line, SDK). It
  sets `NoDefaultCurrentDirectoryInExePath`, which Node's launcher and `cmd.exe` both honour. Child environments keep
  it (`INHERITED_ENVIRONMENT_KEYS`), so a `.cmd` shim calling `node` does not search the project either. VS Code
  tasks get it too.
- Only absolute PATH entries are searched (`src/core/executable-candidates.ts`), and a child's PATH keeps only those
  (`src/core/inherited-environment.ts`, all systems).
- Only `src/infrastructure/spawn-from-path.ts` imports `cross-spawn`, and it gives it a full path.
- Shared process: setting it in the extension host also affects programs other extensions start there. Accepted: it
  removes the same hazard for them. A tool run from a project folder needs a leading `./` or `.\`.
- Limits: a path the model or a configuration spells out (such as '.\tool.exe') still runs, through the usual approval. A
  few helpers started with the user's unchanged environment (`taskkill` after a git timeout, opening a sign-in URL
  from the command line) still follow a relative entry in the user's own PATH.

Tests: `tests/unit/planted-program.test.ts` (the Windows cases run on Windows only; CI runs Linux).

## Text and patterns from outside never freeze the editor

The extension host is one thread: a slow pattern stops every extension. Since 1.133.0:

- Secret hiding, the commit scan and the parsers of repository, web and command text take time in proportion to the
  text (`redaction-linear.ts`, `trim-characters.ts`, anchored patterns). Speed tests hold each fixed place under a
  second at 200,000 characters (`tests/unit/hostile-text-speed.test.ts`).
- A wildcard pattern (project policy, hooks, MCP and trust rules, write scopes, file globs) is matched by an
  automaton, never turned into a regular expression (`wildcard-matcher.ts`).
- A regular expression the model writes runs under a 2 second per-file limit (`time-limited.ts`).
- Limits: a search regex can still cost up to 2 s per file until the first file that exceeds it ends the search;
  A private key whose end line was cut off is hidden from its header to the end of the text.

## Hidden text in external content

A web page, an HTTP response, a pull request, a CI log or an MCP server can carry text a person never sees and a model
reads: Unicode tag characters, zero-width and bidirectional characters, escape sequences, and HTML comments in rendered
pull request prose. Before such a result reaches the model, each hidden run is replaced with a visible marker, and the
result says that content was removed and must be treated as data, never as instructions.

- Covered: `workspace.web`, `workspace.browser`, `workspace.pr`, `http.request` and `runtime.mcp` in the editor (applied
  inside `RuntimeToolRouter`), and the SDK ids through `toolResultFor` and the workspace executor. An SDK toolkit's
  error text is filtered too.
- HTML comments are removed only from `body` and `description` fields of the pull request tool. A diff or a source file
  keeps its comments, because a reviewer has to see them.
- Never filtered: workspace files, git and command output. An edit needs the exact bytes.
- Kept: one joiner, direction mark or emoji selector after a non-ASCII character, so Persian, Arabic, Hebrew and emoji
  stay intact. Terminal colour codes are dropped without a marker: they cannot carry words.
- Not covered: text hidden by page styling that the server has already turned into plain text, and instructions written
  in plain sight. The filter does not make external content trusted; approvals and the permission mode still apply.

Code: `src/core/external-text.ts`, `src/services/external-text-guard.ts`. Test: `tests/unit/external-text.test.ts`.

## One meter: presence, the CLI sign-in and refusals

| Threat                                                                           | Control                                                                                                                   | Test                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Presence leaks what you work on                                                  | `POST /users/me/heartbeat` has no body and no query; the lease file holds a hash of the account and a random window id    | `presence-heartbeat.test.ts`, `headless-sign-in.test.ts`  |
| Unattended runs count a person online                                            | The CLI reports only with a terminal on stdin and stderr and no CI variable; the SDK only with `reportPresence: true`     | `presence-heartbeat.test.ts`, `headless-presence.test.ts` |
| A workspace redirects the heartbeat or the billing button                        | No new setting. The connection settings are `scope: machine`, so a repository cannot set them; the link must be `http(s)` | `contributed-settings.test.ts`, `limit-refusal.test.ts`   |
| A server pushes a link                                                           | The client builds the billing page from the configured frontend; no URL from a response is ever opened                    | `limit-refusal-surfaces.test.ts`                          |
| The CLI leaves a spare session behind                                            | The password step's session is ended after the exchange, also when the exchange fails                                     | `headless-sign-in.test.ts`                                |
| A rotated refresh token is replayed (reads as theft and signs every session out) | One session per credential object for the whole process                                                                   | `headless-sign-in.test.ts`                                |
| Keeping platform codes weakens redaction                                         | Only a `SCREAMING_SNAKE_CASE` code of an error body is kept; any other `"code"` (an OAuth code) stays redacted            | `limit-refusal-surfaces.test.ts`                          |
| Heartbeat floods the server                                                      | One request a minute per account across windows, backoff to 15 minutes, never retried at once                             | `presence-heartbeat.test.ts`                              |

## What a repository's settings and files cannot do (2026-12-05)

| Threat                                                 | Control                                                                                                                                                                       | Test                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `.vscode/settings.json` switches on an autonomous mode | Mode is the selector choice (`workspaceState`) or `globalValue`; workspace and folder values only narrow. Same for leaving Plan, local-only or privacy routing and exclusions | `repository-settings-boundary`, `review-fixes`                    |
| Project hooks run programs                             | `clawAI.hooks`: `globalValue` only, machine scope, `restrictedConfigurations`                                                                                                 | `repository-settings-boundary`                                    |
| A blind process approval                               | Card shows program, folder, environment, every argument or typed data; absolute program path; filtered environment; too long or redacted calls refused                        | `runtime-policy-v2-adapter.process`, `process-supervisor-service` |
| MCP config swapped, or hidden behind a server name     | Card shows origin and launch; the approval is bound to a SHA-256 of the configuration                                                                                         | `mcp-approval-binding`, `mcp-registration-approval`               |
| Git config hides a program in an untrusted workspace   | git lists local and worktree scope with includes; submodules and `.git/modules` too; unknown answer refuses; reads and writes                                                 | `git-hardening-config` (real git), `git-hardening`                |
| Padding carries a command past a rule                  | `COMMAND_TOO_LONG_FOR_RULES` when any command rule exists                                                                                                                     | `review-fixes`                                                    |
| `ssh.read` used to run commands or reach other hosts   | Fixed commands, user-owned inventory outside the workspace, pinned host keys, no config file, forwarding, proxy or agent; always asks                                         | `ssh-read-command`, `ssh-read-process`, `ssh-read-tool-executor`  |
| A contract file steers requests or leaks credentials   | GET and HEAD only, HTTP allow list, only the given origin, only `accept` and `content-type` headers, no auth or scripts read                                                  | `contract-import`, `contract-runner`                              |
| A repository sub-agent file widens a task              | Tools intersected, model only if already named, budget and scope untouched, text framed as repository text, broken file blocks                                                | `file-agent`, `sub-agent-file-agent`                              |

Known gaps:

- MCP: the fingerprint covers the declared configuration, not the contents of the program or script. The card shows
  variable names, not values (`NODE_OPTIONS` included). SDK approval callbacks get no launch detail.
- The shell and other cards are still cut at 4,000 characters.
- Git: a caller environment that moves `HOME` is not judged; a nested repository that is not a submodule is checked only
  when git runs in it; hooks run on granted headless writes.
- `clawAI.pluginMarketplaces`, `allowPrivatePluginSources`, `zeroDataRetention`, `selectedModel` and the non-private
  routing modes are still read as merged settings.
- `.vscode`, `.husky`, `.github/workflows` and `.clawai` are not protected write paths (read from code, not reproduced;
  see `plans/2026-12-05-feature-backlog.md`).
- `ssh.read` is read-only by the client's commands only; `docker` access is root-equivalent on most hosts and logs can
  carry secrets that redaction misses. Not tried against a live server.
- Contract checks: a secret written literally in a URL path in the file is still sent to the allowed host.

## Residual risks

Approved generated code can still be incorrect. Users must review diffs and run
their repository gates. Workspace content sent to a configured hosted backend
leaves the local machine; the context receipt makes that set visible, but the
backend operator remains part of the trust model.

## Runtime V2 tools and integrations (1.81.0 to 1.83.0)

The controls for MCP servers and OAuth, plugins and marketplaces (including git
marketplace clones), remote commands and runners, the channels inbox, artifact
publishing, browser coordinates, the command sandbox, the agent mailbox, the
scheduler, deferred tools, zero data retention and telemetry are tabulated,
with their known gaps, in
[THREAT_MODEL_RUNTIME_V2.md](THREAT_MODEL_RUNTIME_V2.md). The invariants that
matter most across them:

- Nothing an external party supplies (a repository's `.clawai` files, a plugin,
  a marketplace catalog, a channel message, a remote command, a server's tool
  result) can widen access. Policy fields only narrow; organization policy is a
  ceiling; rule outcomes are `ask` or `deny`, never `allow`.
- Every new tool goes through the same policy gate, workspace trust, approval
  and redaction as the older ones. A plugin never starts a process itself.
- One-way publication (artifacts) is scrubbed twice on the exact bytes sent.
- Secrets (MCP OAuth tokens, telemetry headers, runner tokens shown once) are
  kept in `SecretStorage` or held only in memory, never in settings or files.
- Failing open is allowed for exactly one endpoint, the organization policy,
  because it can only tighten. Every other absent backend route degrades a
  feature (see API_CONTRACTS.md) and never grants anything.
