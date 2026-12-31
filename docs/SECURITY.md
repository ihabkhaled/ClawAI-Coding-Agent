# Threat model and controls

What this page is: the threat model of the extension and the controls that exist in the code, with the file or test
that holds each one. How to use it: read the section for the thing you change (credentials, context, edits, commands,
network, text from outside) and open the code and tests it names. Where a control is only described by a source and
not tested here, the page says so. Limits are stated next to each control.

## Protected assets

- ClawAI access/refresh tokens and account passwords;
- source code and proprietary workspace context;
- provider/model entitlement and quota data;
- file-system integrity;
- backend and webview trust boundaries.

## Threats

### Credential disclosure

In the editor, passwords stay in the ClawAI web app; the command-line client and the SDK can sign in with
`CLAW_EMAIL` and `CLAW_PASSWORD` and end that password session right after the exchange
([AUTHENTICATION.md](AUTHENTICATION.md#headless-sign-in)). Browser authorization uses PKCE, exact
state validation, and a one-shot `127.0.0.1` callback. Tokens use
origin-scoped `SecretStorage` (`clawAI.session.v2.<digest of the origin>`); exchanged candidate credentials remain staged
until profile validation and attempt-ownership checks succeed. The legacy
origin-agnostic credential is discarded instead of attributed by guesswork.
Backend and frontend URLs reject embedded credentials, a query or a fragment, and `http` unless the host is
`localhost`, `127.0.0.1`, `[::1]` or `claw.local` (`src/core/configuration.ts`). Logger and
backend errors redact bearers, query parameters, secret keys, and assignment
syntax.

### Prompt injection and context exfiltration

Workspace files are labeled as untrusted data. Collection is opt-in through a
command/context mode, bounded (`clawAI.maxContextFiles`, default 40; `clawAI.maxContextBytes`, default 200000), and
receipt-producing. Two layers refuse files:

- Code nobody can switch off, `isSensitiveWorkspacePath` in `src/core/workspace-path-policy.ts`: `.git`, `.ssh`,
  `.npmrc`, `.pypirc`, `.netrc`, private-key names, `.env` and `.env.*`, names with a secret, credential, API key,
  private key or token word, and data files named like a password store. The receipt names the reason `sensitive`.
- The setting `clawAI.exclude`. Its shipped default also lists `node_modules`, `dist`, `build` and `coverage`, which
  are about size, not privacy. A user value replaces the shipped list; a workspace value can only add entries
  (`effectiveExclude`, `src/services/configuration-service.ts`).

Files named in `.clawai/ignore`, `.cursorignore`, `.aiexclude`, `.codeiumignore`, `.clineignore` or `.geminiignore`
are not opened, searched, listed, changed or sent by the agent's own file tools (since 1.147.0; a terminal command can
still read them). In the command line and SDK the setting comes from `--private-exclude` and the workspace's
`settings.json` in its `.vscode` folder; a settings file that cannot be read stops the run. See [private files](wiki/features/private-files.md).

### Text from the web

Pages, search results, connected apps and pull request threads can carry instructions written for the agent. Once such
text is in a conversation, the writes and commands that follow are put to a person, in every approval mode but Bypass
permissions.

### What runs without a question since 1.176.0

- **Plain reads in Ask mode:** a named read, list, stat or binary-metadata of ordinary workspace files. Not search or
  glob, secret files, documents or recordings (they are sent out to be read), another workspace folder, or anything a
  written policy names (`src/core/plain-read.ts`).
- **Web search** in Auto Edit and Auto. Fetch, crawl and extract ask as before.
- **Never silently:** an image, a recording or a video, in any mode, Bypass included.
- **Search and glob answers** leave out links that lead outside the folder, built-in secret files and files a written
  deny rule names (`src/core/searchable-path.ts`, `src/infrastructure/search-link-target.ts`).
- Tests: `plain-read-approval`, `owner-web-and-media-answers`, `search-path-rules` in `tests/unit/`.

### Bypass permissions

`BYPASS_PERMISSIONS` asks nothing except before a destructive action (such as deleting), an administrator elevation or a
production action, including a production database write: that question still reaches the person (owner decision, 30
December 2026; `src/core/policy-v2.ts`, whose rail applies to Bypass, and `src/core/bypass-permissions.ts`, which never
auto-answers an R4 card). An MCP tool named for deleting, or handed such a command, asks as well.
A command whose text deletes or raises rights asks too (removing packages or an editor extension, and resetting or
deleting hosted data, count), and so does a change that
deletes a file on the older edit path (2026-12-31, `src/core/destructive-command.ts`). That reading is text detection,
not a sandbox: a script file, a package script, a variable, an alias, an unlisted program or text built at run time
passes it unseen. Everything else runs without asking: commands, edits (protected files, external output folders
and changes after web text included), tools, and the tools' own second questions (commit, pull request, browser origin,
changed Git hooks). Desktop actions are not among them: every desktop action still asks. What still holds: Workspace Trust, secret-path and workspace-boundary denials, every
deny of a project or organization policy, the questions those policies write down (`requireApproval`, rules), and any
organization ceiling, which rules Bypass out. So does an organization policy that is not known yet (not loaded, or its
fetch failed): until one is, Bypass asks like Ask for Approval. The Plan agent overrides it, and a changed Git hook it
lets run is never recorded as trusted. It is switched on by one warning, from the selector or from the user's
settings; a workspace or folder setting can never switch it on. Desktop session start, screenshot sending, connected-app
consent cards, remote-control and scheduled-job approvals still ask.
Removing the setting, even while the editor is closed, forgets the acceptance. The warning is not repeated over an Ask
chosen in the selector or written by the workspace.

### Writes that are asked in Auto Edit too

Outside runtime runs: a delete; a write no run asked for (a spec, a diagram, debug-line cleanup, code taken from an
answer); and anything a project or organization `requireApproval` names. The Plan agent refuses every write.

### What a timeline row shows

Command output and edit diffs are masked before they are cut, including upper-case assignments ending in `_PASS`,
`_SK`, `_KEY`, `_TOKEN` and `_SECRET`. A file named by `clawAI.exclude` or an ignore file shows line counts only.

- **What marks a conversation:** web research (asked for, or reported by the server); a tool the server ran for the
  answer; the agent's web, connected-app (MCP), pull request and remote-server tools; the browser and HTTP tools when
  the address, or where a redirect led, is not this machine; a sub-agent doing any of these.
- **What keeps the mark:** reopening the window, resuming a run or a command line thread, branching, and continuing
  from a summary of a marked conversation. A mark is never removed.
- **In the editor:** every operation that is not a read is asked. "Apply" on code from an answer shows the review.
- **Command line and SDK:** an interactive terminal asks. The SDK asks its approval callback. With neither, the
  operation is refused and the run ends `blocked` with the reason. No flag turns this off.
- **Tests:** `tests/unit/web-text-approval.test.ts`, `web-text-carried.test.ts`, `sdk-web-text-approval.test.ts`.

**Limits.** The mark records where text came from, so it cannot see text that arrives by another route:

- Text a person pastes, types, attaches or saves into the workspace cannot be recognised.
- The output of a command is not treated as web text.
- A search run on the same conversation outside this extension, and a result handed back from a runner session, do
  not mark it.
- Marks are kept on one computer.
- Reading is not asked about, and that includes opening a web address.

### Charts, sources and file cards in answers

- A chart is data only (`src/core/answer-chart.ts`): a zod schema with caps (60 values, 60 characters a label, no
  negative or unbounded number). It is drawn as the same rect, path and text shapes a diagram uses, never markup.
- Sources and files come from the metadata the server stored beside the answer, read by the host. The panel sends
  only a conversation id and receives only those two lists. A source must pass the link check below. A file is named
  by a job id that fits `[\w-]{1,100}`; the address is built on the host, redirects are refused, the size is capped,
  and media must sniff as the kind asked for. Nothing is fetched until the person presses Open or Save as; Open uses
  a copy only this user can read; nothing is run by the editor. An SVG or HTML file opens in the system's own app,
  where its script could run in that file's own page. An STL model is accepted on its declared type alone.

### Links and tables in answers

An answer is untrusted text, and so is every address in it.

- Only `http` and `https` become links, never an address with a user name or password, a space, a control or a
  format character (bidirectional overrides included), or more than 2,000 characters (`src/core/answer-link.ts`).
  `javascript:`, `file:`, `command:`, `vscode:` and relative targets stay as typed text.
- The panel holds no address it could follow: a link has no `href`. A click or Enter sends the address to the host,
  which validates the message with zod, checks the address again and only then calls `vscode.env.openExternal`.
- The tooltip of every link is the address it opens, normalized (an internationalized host shows as punycode). Inside
  a link's label no second link is read, so a label that looks like an address cannot open a different one by itself.
- A Markdown image is a link too: nothing is ever loaded, and the content security policy is unchanged.
- An address that carries on into letters the parser does not read (an internationalized path) is not linked at all,
  rather than cut to half an address.
- Tables are built from elements with `textContent`, capped at 30 columns and 500 rows; past that they are shown as
  typed. Tests: `answer-tables-and-links`, `answer-rich-script` in `tests/unit/`.

### Untrusted attachments

Composer attachments are untrusted input. The webview rejects oversized
batches before reading their bytes, while the extension host independently
validates the count (at most 10), canonical Base64 representation, decoded size
(50 MiB each, 100 MiB together), filename, and MIME allowlist before any upload
(`src/core/chat-attachment.ts`). A file over 4 MiB goes up in pieces; the server
virus-scans the assembled file before completing the upload, and a failed or
cancelled upload deletes its session.

Attachment filenames are screened against the same credential-name policy
(`isSensitiveWorkspacePath`) that denies `.env`, key material and credential-shaped
names to context collection. The agent's file tools use a slightly looser variant
(`isSensitiveToolPath`) that lets a source or document file whose name only
mentions `secret` or `credential` (`staged-secret-scan.ts`) be opened. The extension host is the boundary and refuses them whatever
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
review after any intervening change. Files that can run code later or change the
agent's own limits (editor tasks, git hooks, CI files, package scripts, ClawAI's own
folder and the ignore files) ask in every mode; the list is in code
(`src/core/protected-paths.constants.ts`) and the setting `clawAI.protectedPaths`
(machine scope, the user's own value only) can only add to it
([ADR 0019](adr/0019-approvals-show-the-real-effect-and-protected-files-always-ask.md),
[protected files](wiki/features/protected-paths.md)).

In Manual mode, approving routine workspace access once stores only a boolean
grant in VS Code's global state (`globalState`, key `clawAI.routineAccessApproval.v2.<selected folder>`, so it is per workspace folder). It covers non-sensitive context
collection and proposal generation for that workspace across reloads. It does
not authorize commands, and it never weakens Workspace Trust, secret
exclusions, path validation, command validation, or atomic apply. Full Access
applies validated file changes automatically after its one-time confirmation;
development commands remain an explicit approval boundary.

### Malicious model commands

In the edit-proposal flow (`src/core/edit-plan.ts`), command plans are optional, bounded, and require an explicit
in-extension review even in Full Access. In Runtime V2 the decision comes from the permission matrix: in
Autonomous Scoped (Full) `workspace.command.run` runs without asking, `workspace.shell.run` always asks, and R3 and
R4 work (commit, push, delete, MCP calls) asks
([PERMISSION_MATRIX.md](PERMISSION_MATRIX.md)). Executables use a development-tool allowlist.
In the edit-proposal flow only, inline interpreter programs, outside-workspace arguments, shell chaining,
redirection, substitution, environment expansion, privilege tools, destructive
utilities, and mutating Git commands are rejected. The command tools (command line, SDK and agent runs) match the
program name only, so an allowed `node` can start other programs; the command sandbox is the containment there. Working directories must be
safe relative workspace paths; assignment-form and canonical filesystem paths
must remain inside the frozen workspace. In the edit-proposal flow commands run in a visible VS Code task
terminal and are cancellable.

### Webview injection

Inbound messages use a discriminated Zod union with length and cardinality
limits (`src/webview/chat-inbound-message.ts`). The chat page's CSP uses `default-src 'none'`, a fresh
cryptographic nonce for scripts (`src/webview/chat-view-provider.ts`), and extension-local styles and fonts; images
may also come from `data:` and `blob:`. Dynamic content is rendered with DOM text nodes and
`textContent`; it is never assigned to `innerHTML` (the scripts under `media/` hold no `innerHTML`; several tests,
for example `tests/unit/media-dom-text-literals.test.ts`, guard it).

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
- GitHub secret scanning and push protection are on for the repository (a GitHub setting; not visible in the tree,
  and `npm run security:check` lists its open alerts).
- Dependencies: `npm audit --audit-level=moderate` over every dependency (development tools
  included) runs in `.githooks/pre-push` and the Security scan workflow, next to OSV-Scanner
  (pinned, checksum verified); the CI `audit` lane (`.github/workflows/ci.yml`) also runs
  `npm audit --omit=dev --audit-level=high`. CodeQL default setup and Dependabot alerts and security updates are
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
  refused: its WebRTC and other direct connections cannot be turned off. The default engine is the machine-scope
  setting `clawAI.browser.engine` (`chromium`, `chrome`, `msedge` or `firefox`; restricted in an untrusted workspace).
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
- Calls to the ClawAI backend refuse redirects (1.153.0), so a token or the client version cannot follow one elsewhere.
- A continued conversation is checked for answers built from outside text in the editor, the command line and the SDK.
  The history is read in pages of 100, at most 30; a longer one counts as holding it. A history that cannot be read
  makes that run ask (or be refused where nobody can answer) without marking the conversation, and Stop ends the read.
  The older engine's edits are checked the same way.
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
- A regular expression the model writes runs under a 2 second per-file limit (`time-limited.ts`,
  `SEARCH_FILE_TIME_LIMIT_MS`). Workspace searches and listings answer within 20 seconds with what they found, and a
  local file tool that does not answer is stopped after one minute
  ([ADR 0020](adr/0020-a-workspace-search-answers-within-a-time-limit-with-what-it-found.md)).
- Limits: a search regex can still cost up to 2 s per file until the first file that exceeds it ends the search;
  A private key whose end line was cut off is hidden from its header to the end of the text.

## Hidden text in external content

A web page, an HTTP response, a pull request, a CI log or an MCP server can carry text a person never sees and a model
reads: Unicode tag characters, zero-width and bidirectional characters, escape sequences, and HTML comments in rendered
pull request prose. Before such a result reaches the model, each hidden run is replaced with a visible marker, and the
result says that content was removed and must be treated as data, never as instructions.

- Covered (`EXTERNAL_TEXT_TOOL_NAMES`, `src/core/external-text.constants.ts`): `workspace.web`, `workspace.browser`,
  `workspace.pr`, `workspace.pull-request`, `workspace.contract`, `workspace.editor`, `workspace.create-media`,
  `http.request`, `ssh.read` and `runtime.mcp` in the editor (applied where the tools are registered, by
  `guardExternalText`), and the SDK ids (`browser.page` and the rest) through `toolResultFor` and the workspace
  executor. An SDK toolkit's error text is filtered too.
- HTML comments are removed only from `body` and `description` fields of the pull request tools. A diff or a source file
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

| Threat                                                                 | Control                                                                                                                                                                       | Test                                                              |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `settings.json` in its `.vscode` folder switches on an autonomous mode | Mode is the selector choice (`workspaceState`) or `globalValue`; workspace and folder values only narrow. Same for leaving Plan, local-only or privacy routing and exclusions | `repository-settings-boundary`, `review-fixes`                    |
| Project hooks run programs                                             | `clawAI.hooks`: `globalValue` only, machine scope, `restrictedConfigurations`                                                                                                 | `repository-settings-boundary`                                    |
| A blind process approval                                               | Card shows program, folder, environment, every argument or typed data; absolute program path; filtered environment; too long or redacted calls refused                        | `runtime-policy-v2-adapter.process`, `process-supervisor-service` |
| MCP config swapped, or hidden behind a server name                     | Card shows origin and launch; the approval is bound to a SHA-256 of the configuration                                                                                         | `mcp-approval-binding`, `mcp-registration-approval`               |
| Git config hides a program in an untrusted workspace                   | git lists local and worktree scope with includes; submodules and `.git/modules` too; unknown answer refuses; reads and writes                                                 | `git-hardening-config` (real git), `git-hardening`                |
| Padding carries a command past a rule                                  | `COMMAND_TOO_LONG_FOR_RULES` when any command rule exists                                                                                                                     | `review-fixes`                                                    |
| `ssh.read` used to run commands or reach other hosts                   | Fixed commands, user-owned inventory outside the workspace, pinned host keys, no config file, forwarding, proxy or agent; always asks                                         | `ssh-read-command`, `ssh-read-process`, `ssh-read-tool-executor`  |
| A contract file steers requests or leaks credentials                   | GET and HEAD only, HTTP allow list, only the given origin, only `accept` and `content-type` headers, no auth or scripts read                                                  | `contract-import`, `contract-runner`                              |
| A repository sub-agent file widens a task                              | Tools intersected, model only if already named, budget and scope untouched, text framed as repository text, broken file blocks                                                | `file-agent`, `sub-agent-file-agent`                              |
| A sub-agent or agent run leaves the chosen router mode                 | The mode goes on the run start; a server that cannot take it gets no sub-agent, and a composer agent run keeps the older engine                                               | `sub-agent-handover`, `run-queued-agent-attachments`              |
| A resumed run forgets its route                                        | The journal keeps mode and model; a journal without the mode starts no sub-agent unless the composer shows local models only                                                  | `approval-receipt-studio`, `sub-agent-handover`                   |
| A tool call rewrites how a run is resumed                              | On a journal with a recovery capsule a save takes only notes (labels, pin, references, summary); no save creates a capsule or receipts                                        | `journal-host-records`                                            |
| A write plants code that runs later (task, hook, CI)                   | Protected files ask in every mode; the list is code, `clawAI.protectedPaths` (user value) only adds; an SDK run with no approver refuses                                      | `protected-paths`, `protected-paths-call`, `sdk-protected-writes` |
| A repository's folder choices take the user's rights                   | A model, effort or non-private routing choice a folder names waits for one yes in this workspace; a folder may always ask for more privacy                                    | `configuration-service`, `repository-settings-boundary`           |

Known gaps:

- MCP: the fingerprint covers the declared configuration, not the contents of the program or script. The card shows
  variable names, not values (`NODE_OPTIONS` included). SDK approval callbacks get no launch detail.
- A card whose text is too long opens it in full in a read-only document; if that document cannot open, the call is
  refused (`src/services/runtime-approval-document.ts`, 1.147.0). An approval card is still only as honest as the
  text it can show: the SSH card shows the name from the user's inventory, not its address.
- Git: a caller environment that moves `HOME` is not judged; a nested repository that is not a submodule is checked only
  when git runs in it; hooks run on granted headless writes. While a sandbox confines commands (editor and `--sandbox`), what git could run is
  fingerprinted before the first confined command: hooks folder (with husky's scripts), submodule hooks, program and
  redirecting config, folder remotes. A difference is put to the person in the editor (no yes, no git) and refused on
  the command line, naming the files (2026-12-24, `git-planted-by-sandbox`, `git-agent-hook-guard`). Baselines live in
  the editor's storage or the headless state folder, never where a command can write; an SDK host keeps them in
  memory. Before an operation that runs hooks, what the hooks name is compared too: repository scripts, the
  `package.json` scripts they start (with `pre`/`post`), and the lint-staged and lefthook settings
  (`git-hook-references`). It reads words, not a shell: not followed are scripts calling scripts, names built from
  variables, another package's scripts (`--prefix`, `-w`, `cd`), `run-s` and `concurrently` shorthands, source files a
  linter or test run loads, and installed tools. Still open: those; a command still running can write between the check and git; the editor's own Git extension is not
  checked.
- Git and `gh` started by the extension, command line or SDK itself (panel reads, CI watch, worktrees, pull requests,
  the write-scope revert) pass one gate (`prepareGitSpawn`). Once a command has been sandboxed in a repository, a call is
  refused (the editor's command runner asks first) when config that names a program or moves the work tree
  (`core.worktree`), a submodule's such config, or the git directory differs from the record; a push or `gh` also when a
  folder remote differs. Hooks do not stop a read, which runs none. `gh` starts its own git: it gets the same refusals
  and `core.fsmonitor=false` (2026-12-24, `git-planted-host-calls`).
- `clawAI.pluginMarketplaces` and `clawAI.zeroDataRetention` are declared with application scope and
  `clawAI.allowPrivatePluginSources` with machine scope, so a workspace file cannot set them. `clawAI.selectedModel`
  has resource scope; a folder's value, effort and non-private routing modes wait for one yes in the workspace
  (`appliedValue`, `src/services/configuration-service.ts`).
- Protected write paths cover `.vscode`, `.husky`, `.github/workflows` and `.clawai` since 1.140.0 and 1.147.0 (the
  earlier gap listed here is closed); a path outside the list, such as a script a build calls, is not protected.
- `ssh.read` is read-only by the client's commands only; `docker` access is root-equivalent on most hosts and logs can
  carry secrets that redaction misses. Not tried against a live server.
- Contract checks: a secret written literally in a URL path in the file is still sent to the allowed host.

## The command sandbox is on by default (2026-12-24)

- `clawAI.commandSandbox.mode` defaults to `auto`: commands run inside bubblewrap, sandbox-exec or docker when the computer has one, with the network off.
- The setting is machine scope. A project's own settings are never read, so a cloned repository cannot turn it off or open the network. A policy value or the user's own value wins over the default.
- Where no sandbox exists (Windows without docker), commands run unsandboxed and every result says so. The editor's warning is shown only when the person chose the mode.
- When the sandbox blocks a command (network, a write outside the workspace, or its own start), the model is told it was the sandbox and not to look for another way. Only the person can allow network or turn the sandbox off, through a prompt. The command is never rerun outside the sandbox.
- The command line and SDK stay opt-in; a script that never passed `--sandbox` behaves as before.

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
- Failing open is allowed for the organization policy, because it can only
  tighten (`src/backend/organization-policy-client.ts`). The model-access hint
  for the model picker also yields no entries on an old backend, which grants
  nothing: the send path stays the gate (`src/backend/model-access-client.ts`).
  Every other absent backend route degrades a feature (see
  [API_CONTRACTS.md](API_CONTRACTS.md)) and never grants anything.

## Where the code and tests are

- Credentials and sign-in: `src/core/session-vault.ts`, `src/services/browser-authorization-service.ts`,
  `src/core/loopback-authorization.ts` ([AUTHENTICATION.md](AUTHENTICATION.md)).
  The sign-in listener answers 400 to any request whose Host header is not exactly its own `127.0.0.1:<port>`, so a
  DNS-rebinding page cannot reach it, and a refused request never uses up the one-time state.
- Context, paths and attachments: `src/core/workspace-path-policy.ts`, `src/core/context-collector.ts`,
  `src/core/chat-attachment.ts`, `src/core/protected-paths.constants.ts`, `src/core/private-files.constants.ts`.
- Edits and commands: `src/core/edit-plan.ts`, `src/infrastructure/vscode-workspace-edit-adapter.ts`,
  `src/services/runtime-policy-v2-adapter.ts`.
- Network: `src/core/network-address.constants.ts`, `src/sdk/`, `src/infrastructure/browser-session-egress.ts`.
- Secret scanning: `.github/workflows/security-scan.yml`, `.gitleaks.toml`, `.githooks/`, `scripts/security-check.mjs`,
  `scripts/ship-lib.mjs`, `tests/helpers/fake-secrets.ts`.
- Per-table tests are named in the tables above; run one with `npx vitest run tests/unit/<name>.test.ts`.
- The tables for Runtime V2 tools are in [THREAT_MODEL_RUNTIME_V2.md](THREAT_MODEL_RUNTIME_V2.md); the owner-level
  security page is [the wiki security page](wiki/security/README.md); the reporting policy is the root
  [SECURITY.md](../SECURITY.md).

Review when: a guard, a setting that widens what the agent may reach, a scanner or its workflow, the address table,
or the credential storage changes; or when a release notes a security fix.

Last verified: 2026-12-24.
