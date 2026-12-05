# Engineering memory (ClawAI Coding Agent)

Dated lessons: what happened, why a rule exists, what to do next time. Rules say what must be done
(`docs/RULES.md`); skills say how (`skills/`); memory says why and what bit us. Newest first.

### The repository could write what the guard read (2026-12-05)

**What happened.** An audit found the approval mode and hooks read with `get`, process and MCP cards that hid what ran,
and a hand-written git config parser with four ways past it.
**Lesson.** For every guard ask who can write its inputs and who sees what is approved. Ask the program that owns a format
instead of parsing it. A selector that writes '.vscode/settings.json' stores the user's choice where a repository writes.
**Next time.** `docs/RULES.md` 20 to 22. Features built as separate files were unreachable until a wiring step: check the
call path before calling anything done. Stage new files before `coverage:scope`.

### A copy of the runtime's proxy rules dropped the pin (2026-11-30)

**What happened.** With Node's environment proxy on, `pinnedFetch` asked its own `NO_PROXY` matcher whether the proxy
would take the request and, if so, called `fetch` without the pin. `fetch` bypassed the proxy for spellings the copy
did not know and dialled the rebound address. A probe on six Node versions showed `fetch` and `node:http` disagreeing
with each other and with themselves across versions (`NO_PROXY=.rebind.test` for `rebind.test` goes to the proxy
under `fetch` in 22.23.3 and 24.5.0, and direct in 24.18.0 on Windows and 26.13.0).
**Lesson.** A copy of someone else's rules cannot be made right. Make the decision yours and remove theirs: an agent
that holds only the proxy, or one that holds none. Ask the runtime only for facts it states
(`globalAgent.options.proxyEnv`). Taking over a job also takes over its failures: Node's own tunnel error printed the
proxy password on 22.21.0 and 24.5.0, and an abort raised nothing while a tunnel was pending. Only the older
versions' test runs showed the first.
**Next time.** `docs/RULES.md` 27. To test real routing without the network: bundle with esbuild, run in a child
with `NODE_USE_ENV_PROXY=1`, replace `dns.lookup` in the child, and listen on 127.0.0.1 and 127.0.0.2
(`tests/unit/env-proxy-rebinding.test.ts`). Other Node versions: a container with `--network none` over a copy with
its own `npm ci`; use an image that has `openssl`, or the tunnel case is skipped.

### The tool sent the request, then refused it (2026-11-30)

**What happened.** From 1.96.0 `http.request` compared the peer in the response callback. The editor's proxy carried
the request, over HTTPS all the way to the server, and the tool then reported "The peer is not the approved address".
1.137.0 moved the other senders to a check before the first byte and left this one. The same trial showed VS Code
1.106.0 putting a proxy password into the error the model reads.
**Lesson.** A check that refuses must run before the write; test it by what the other side received, not by what the
caller returned. When one sender gets a rule, look for every other sender. A hand trial under the editor's real code
shows what a stand-in assumes away: it also showed the HTTPS delivery and the password.
**Next time.** `holdToApprovedPeer` (`docs/RULES.md` 26). Stand-in: `tests/helpers/editor-proxy.ts`. Real code, no
window: bundle the sender with esbuild, require
`.vscode-test/<build>/resources/app/node_modules/@vscode/proxy-agent`, assign `createHttpPatch(...)` onto `node:http`
and `node:https`, and run it in plain Node against a loopback proxy that records and also answers `CONNECT` (trust the
test CA with `NODE_EXTRA_CA_CERTS`).

### The check and the connection each resolved the name (2026-11-30)

**What happened.** Four paths judged a name's addresses and then called `fetch` or `git`, which resolved it again;
the MCP transport judged nothing. One check also asked "is the server inside?" with a second lookup of its own.
**Lesson.** Judge once and hand the answer to the connection. In the editor, `agent: false` does not mean "this
agent": VS Code swaps in its proxy agent. It keeps a custom `lookup` on a direct connection, uses `agent: false` to
switch the proxy off under `http.proxySupport: on`, and behind a proxy the peer is the proxy, so a peer comparison
must listen for its `proxy` event. `http.request` compared always, so behind a proxy it refused (fixed in 1.138.0,
see the lesson above).
**Next time.** `pinnedFetch` (`docs/RULES.md` 25). To prove a rebinding without leaving the machine: two loopback
servers, the address table mocked so 127.0.0.2 is public (`tests/helpers/rebinding.ts`); for real git, curl answers
`*.localhost` with 127.0.0.1 without DNS. The editor's proxy code can be run in plain Node from
`.vscode-test/<build>/resources/app/node_modules/@vscode/proxy-agent` (`createProxyResolver`, `createHttpPatch`).

### Each guard kept its own list of private addresses, and each list had holes (2026-11-30)

**What happened.** Four copies of "is this private" disagreed: one knew almost no IPv6, one failed open on an answer
that was not an address, and the readiness probe trusted a workspace's origin list with no address check at all. An
old test asserted that `not-an-ip` was allowed.
**Lesson.** Refuse everything outside public space instead of listing bad ranges, judge IPv6 on bytes, and fail
closed. An allow list a repository can write needs a second check at every consumer, not only the browser.
**Next time.** Use `src/core/network-address.ts`; never write a range elsewhere. The table of guards, allowances and
rebinding gaps is in `docs/SECURITY.md`, "Which addresses count as inside".

### The redactor ate every error code, and an unlisted ending looped forever (2026-11-30)

**What happened.** `redactText` hides every JSON `"code"` (it may be an OAuth code), and the editor client redacted
an error body before reading it, so each platform code reached the panel as `([REDACTED])` and code-based rules
never matched in the editor. Separately, the server's `run.paused` was in no terminal list; the follow loop
reopened a cleanly closed stream at once and forever, and the idle watchdog never ran because it needs a chunk.
**Lesson.** Read structured fields from the raw body before redacting, keeping only a known shape. Every loop that
reconnects needs a delay and a bound that do not depend on receiving data. Test a refusal through the real client,
not with a hand-built error.
**Next time.** `platformErrorCode` in `src/core/backend-error-body.ts`; the one terminal list in
`src/core/runtime/runtime-terminal-events.constants.ts`; `tests/unit/runtime-stream-clean-close.test.ts`.

### A project folder supplied the programs we ran (2026-11-29)

**What happened.** On Windows the released SDK ran a repository's own `git.exe` for `git status`. The command tool already resolved full paths, so it looked safe; other launches did not. The first checks passed because this machine's agent shell had `NoDefaultCurrentDirectoryInExePath=1` set, which users do not have.
**Lesson.** A Windows security check run from an environment that already sets a protection proves nothing. And `cross-spawn` looks a name up itself, working folder first, then passes the bare name to `cmd.exe`.
**Next time.** Run the probe with `env -u NoDefaultCurrentDirectoryInExePath`; `docs/RULES.md` rule 23; `tests/unit/planted-program.test.ts`.

### A moved view is only proven in a real editor (2026-11-28)

**What happened.** Unit tests, lint and the extension-host lane were green for the Secondary Side Bar move before
anything had looked at where the view ended up. Writing that check took three corrections: newer VS Code opens its own
"Chat" view in the Secondary Side Bar, so a selector on the word "Chat" matched the editor's view (a comma selector
also left its second half unscoped); the title label there is hidden, so the tab is what to read; and on 1.106.0 a
palette opened with the harness's fixed 600 ms pause was not reliable right after a move.
**Lesson.** `vscode.moveViews` returns without an error for an unknown destination. A command that "ran ok" proves
nothing about placement. Check the layout, on the engine floor and on stable.
**Next time.** `tests/vscode-e2e/side-bar-placement.e2e.ts` (wait until the palette's first row is the command);
`skills/add-a-command-or-view/SKILL.md`.

### A fake key in a test is an incident (2026-11-28)

**What happened.** GitHub secret scanning flagged `tests/unit/adv-vision.test.ts`'s fake OpenAI-shaped value as a
public leak. The alert sat open from 2026-10-02 to 2026-11-28. The owner ordered a full history rewrite.
**Lesson.** Never write a complete secret shape, even fake: build it at run time (`tests/helpers/fake-secrets.ts`).
**Next time.** `skills/handle-a-secret-alert/SKILL.md`; record: `docs/incidents/2026-11-28-fake-openai-key-flagged.md`.

### A history rewrite must leave today's tree identical (2026-11-28)

**What happened.** A dry run of `git filter-repo --replace-text` showed it would still change four current files
(short fakes that 1.115.0 missed). Pushing it would have weakened tests silently.
**Lesson.** Compare the HEAD tree before and after on a scratch clone; fix forward until equal, then rewrite.
**Also.** The Release workflow must be disabled during the force-push and until CI finishes (the tag exists); the
first CI run on the rewritten head fails its Version job for the same reason, and the next release turns it green.
GitHub keeps `refs/pull/*` of closed pull requests: only GitHub Support can purge them.

### What `npm run ship` catches that a Windows run does not (2026-11-28)

- `docs/parity/SURFACE_INVENTORY.md` cites test line numbers: any test edit can make it stale (`npm run inventory:surface`).
- A new dot-file at the root (`.gitleaks.toml`) is packaged into the VSIX unless `.vscodeignore` lists it.
- Untracked log files in the tree fail `package:audit` locally; keep logs outside the repository.
- eslint-plugin-import-x 4.18 changed type-import ordering (347 auto-fixable errors); typescript-eslint 8.74 added rules
  that found 38 real issues. Upgrade linters in their own reviewed change.
