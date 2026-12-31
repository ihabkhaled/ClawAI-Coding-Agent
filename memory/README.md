# Engineering memory (ClawAI Coding Agent)

Dated lessons: what happened, why a rule exists, what to do next time. Rules say what must be done
(`docs/RULES.md`); skills say how (`skills/`); memory says why and what bit us. Newest first.

### A finished run with nothing in it was a success (2026-12-31)

**What happened.** `run.completed` alone meant success in the SDK, sub-agents and team, so a silent model gave exit 0 and
dependent agents started on nothing. Many test fixtures faked exactly that run.
**Lesson.** A terminal event says the run ended, not that it did anything.
**Next time.** A fixture for a working run says something or calls a tool (`ANSWERED` in `tests/helpers/scripted-runs.ts`).

### A file type's extension carries its dot (2026-12-30)

**What happened.** A saved picture would have been named `name..png`: `sniffMediaType().extensions` holds `.png`,
file formats hold `png`.
**Lesson.** Two lists of "extension" in one code base can differ by a dot.
**Next time.** Assert the whole file name in the test, not only that something was saved.

### The task list never worked, and the unit tests were green (2026-12-30)

**What happened.** `set-tasks` was refused (`$.tasks is not allowed`): the planning input schema never got the field.
Behind it, a list with nothing in progress returned `current: undefined`, which the runtime refuses. Executor tests
called the executor directly, past both checks. Auto-continue, built on the task list, could never have fired.
**Lesson.** A test that calls the executor proves neither what the registry admits nor what the runtime returns.
**Next time.** Test a new operation through `admitRuntimeInvocation` with its real definition, assert the result is
plain JSON, and try it in the real editor with the fake backend asking for the tool.

### A right-to-left panel did not make Arabic answers right to left (2026-12-30)

**What happened.** The panel mirrored for Arabic, but an answer block followed its first letter (`dir="auto"`), so a
sentence opening with a brand name read left to right, and tables were left-to-right code.
**Lesson.** Page direction and text direction are separate; `dir="auto"` is not a direction rule.
**Next time.** Give every block of model text the direction from `src/core/text-direction.ts`, and test with a
sentence that starts in English.

### A new chat started without the board (2026-12-30)

**What happened.** Rule 31 asked for a board in progress answers, but a new window started in words and the owner had to
ask.
**Lesson.** A behaviour wanted in the first reply has to be written where the first reply reads it.
**Next time.** Every router carries the line, and `tests/unit/board-notice.test.ts` fails when one drops it
([ADR 0029](../docs/adr/0029-every-new-chat-opens-with-the-progress-board.md)).

### Releases landed without their records (2026-12-30)

**What happened.** Fifteen commits (1.164.0 to 1.178.0) shipped with changelog lines but few or no change records,
decisions, wiki, rule or memory updates, although rule 17 requires them. The commit check asks for a document and a
`Docs:` line, and a changelog line satisfies it. One commit (`3857f1ae`) named the permission matrix in its `Docs:`
line and did not change that file.
**Lesson.** A check that accepts any document proves that something was written, not the right thing. A decision made
in a chat or a notes folder outside this repository is not recorded.
**Next time.** Declare the knowledge delta by path at plan time; an owner decision gets its ADR or requirements row in
the same commit. An agent that drives the editor agent records this before it reports done.

### A patch series left out its new files (2026-12-29)

**What happened.** A stashed set of fixes did not compile: two of the patches that made it lacked the new files they
imported.
**Lesson.** A diff of tracked files says nothing about untracked ones.
**Next time.** Stage new files before making a patch, and type-check a clean copy with the patch applied.

### A line with three backticks swallowed the answer (2026-12-29)

**What happened.** An answer line that opened and closed triple backticks started a code block.
**Lesson.** Model text is untidy; a parser needs tests for the inline and nested forms
(`tests/unit/answer-markdown.test.ts`).

### A search that depended on disk speed froze follow-ups (2026-12-23)

**What happened.** A workspace search read files one by one with no time limit. On a slow disk or a large project a
follow-up sat on "searching" until the run died, and narrower searches (one folder, one file) were refused.
**Lesson.** Anything that touches the disk needs a time limit and an answer with what it found so far, and a test that
makes the disk slow. A speed that was fine on the developer's machine is not a promise about the user's.
**Next time.** Searches read in parallel and answer within 20 seconds; a file tool that does not answer is stopped after
one minute (`src/infrastructure/workspace-scan.constants.ts`, [ADR 0020](../docs/adr/0020-a-workspace-search-answers-within-a-time-limit-with-what-it-found.md)).
`tests/unit/workspace-search-slow-disk.test.ts` runs 30 follow-ups through slow files, hung reads, a cut stream and bad
calls. The limits are constants today; whether they
should be settings is an open owner question.

### A test written with Windows paths failed on Linux (2026-12-23)

**What happened.** The slow-disk search test first used Windows-only paths for its fake disk and failed on Linux (the
lead's report of 2026-12-24; the commit message does not mention it). The code under test compares real paths for
containment, and real path functions are not faked, so a path in one machine's style is not inside a workspace root in
the other's.
**Lesson.** A fake file system must use the separator and root of the machine the test runs on, because real path
functions are not faked. The comment at the top of the test says so.
**Next time.** Build fake paths from `process.platform` (`tests/unit/workspace-search-slow-disk.test.ts`, `disk` and
`onDisk`), or use `node:path`. `npm run ship` runs the same Linux container as CI and shows this before the push; run it
after writing any test that names a path. `npm run scan:paths` is for machine-local paths in the repository, not this.

### Line endings in a licence text stopped a release (2026-12-23)

**What happened.** One dependency ships its licence file with CRLF line endings. `THIRD_PARTY_NOTICES.txt` built on
Windows was committed with LF, and the Linux rebuild in the supply-chain lane put CRLF back. The file "changed after the
build", so 1.147.0 was not published ([CI_FAILURES](../docs/CI_FAILURES.md) row 25).
**Lesson.** A generated file that CI rebuilds must come out byte-identical on every machine. Text read from a dependency
carries that dependency's line endings.
**Next time.** `scripts/third-party-notices.mjs` writes every licence text with LF, and
`tests/unit/runtime-licenses.test.ts` rebuilds the file and compares. Any generator that copies outside text should
normalize line endings and have a rebuild-and-compare test. Check with `file <name>` before committing.

### The editor lanes tested the old commit, and a setting name hid inside another (2026-12-23)

**What happened.** The container lanes for the editor archived `HEAD`, so before a commit they tested the previous
version and were green. When the lanes ran on the real tree, the walkthrough test failed (six steps expected, nine
shipped) and four more stale checks surfaced. The same run showed a setting named inside another setting
(`suggestNextPrompt.maxPerDay`), which VS Code cannot store, so changing it did nothing. 1.146.0 reached `main` and was
never released ([CI_FAILURES](../docs/CI_FAILURES.md) row 24).
**Lesson.** A test that does not read the edited tree proves nothing about the edit. A setting key must not be a prefix
of another key.
**Next time.** `scripts/host-tests-container.mjs` archives the working tree and refuses untracked files;
`tests/unit/contributed-commands.test.ts` refuses a setting name inside another (the setting is now
`clawAI.suggestNextPromptMaxPerDay`). Run both editor lanes after the last edit, before `npm run ship`. Also:
`tests/unit/activation-idle.test.ts` compares the registered commands with the manifest, so a command nothing registers
fails the build.

### The meter added up every step (2026-12-23)

**What happened.** The panel summed the tokens of every step. Each step sends the whole conversation again, so a short
run looked like 700,000 tokens and "Context full" appeared far too early.
**Lesson.** A number shown to a user must mean one thing: what the window holds now. The total sent is a different
number and belongs in a tooltip.
**Next time.** [ADR 0022](../docs/adr/0022-the-context-meter-shows-what-the-window-holds-not-what-every-step-sent.md); the
meter shows the window and the tooltip shows the total sent. When adding a counter, write down what it counts.

### A parse failure let a request skip the rules (2026-12-05)

**What happened.** A strict `min(1)` on a new `cwd` field made the whole path-bearing schema fail to parse on an
otherwise harmless empty `cwd`. The policy code then fell back to "no paths and no command", which no project rule can
match, so an autonomous-mode request fell through to an unguarded allow (commit `62bb420a`, 1.142.0).
**Lesson.** When a guard cannot read its input, the answer is "ask or deny", never "skip the rules". A fallback value
that matches nothing is an allow.
**Next time.** `evaluate()` and `outrunsCommandRules()` treat a genuine parse failure as a reason to ask or deny; an empty
`cwd` means "no path". For every new strict field ask what the guard does when this field is the one that fails.

### A bounded tracker forgot a pending approval (2026-12-05)

**What happened.** The tracker that remembers MCP approvals was bounded by count. A burst of approvals pushed a
still-pending invocation out of memory, and `execute()` then treated it as never needing approval (commit `634d3587`,
1.141.0). A process created with environment variables such as `NODE_OPTIONS`, `LD_PRELOAD` or `PATH` could also slip past
a command glob.
**Lesson.** A memory of what still needs approval must be bounded by age, not count, and must never forget a pending
item. A rule that matches on the command string misses what the environment changes.
**Next time.** The tracker is age-bound; `workspace.process` `cwd` is part of the paths a project rule can match; a
process create that sets any environment variable always asks.

### A test skipped the placeholder the editor resolves (2026-12-05)

**What happened.** The manifest's walkthrough steps point at `%walkthrough.X.markdown%` placeholders that the editor
resolves from `package.nls.*.json`. The extension-host test read `package.json` directly and checked the literal
placeholder as a file, so it failed in CI the moment the field changed (commit `5eb90714`, 1.144.0).
**Lesson.** A test that reads the manifest must resolve placeholders the way the editor does, or it tests something the
user never sees.
**Next time.** Resolve through `package.nls.json` as the test already does for `description`. When a manifest field
becomes a placeholder, grep the tests that read it.

### Pushed commits are checked against their parent, not the last push (2026-12-05)

**What happened.** Eight commits stacked locally were pushed together; CI compares the head with its parent, so only the
first carried the delivery bump and the head failed. They were squashed into one commit before the push (commit
`c53e9716`, 1.143.0). The same trap is row 18 in [CI_FAILURES](../docs/CI_FAILURES.md), and it had already happened at
1.122.0.
**Lesson.** One commit per ship. A pile of local commits is a pile of release numbers that do not exist.
**Next time.** Land one commit, push it, then start the next; `npm run ship` now compares the head with its parent and
stops before the push. If a pile exists, squash it before pushing, never after.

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
- `sdk-types-config.test.ts` type-checks the whole public surface: about 10 s alone, over 60 s on a busy machine. It failed the 1.151.0
  gate as a timeout, not as a defect (2026-12-24). Do not run other heavy jobs during `npm run ship`.
- vitest writes its cache into the parent repository. An ENOENT on a cache file while two sessions test is not a failure; run it again once.
- A longer tool description can break the catalog size test (`tool-catalog-size`). Shorten the wording, not the limit.
- A driven editor run waits on Approve inside the ClawAI panel while the card says Running: click it on each poll; a commit asks twice.
- Long inline scripts with quotes or backslashes get mangled by the Windows shells. Write the script to a file, run it, check the result.
- The largest gap an audit found (2026-12-24): owner orders were kept in private notes and never written here. Rule 17 now says where.
- Guarding the commit is not enough: `status`, `restore`, `worktree add` and `gh` also run a repository's programs. Put a git
  check in front of the spawn (`prepareGitSpawn`), never beside one caller (2026-12-24).
- The `npm run ship` preflight does not run the dependency scan: a new advisory shows only as a red Security scan after
  the push. Fix the package and ship a new release (2026-12-30, `minimatch`).
- A new chat panel draws its markup before its first state: markup defaults must claim nothing (no "Disconnected", no
  sign-in screen) until the host has said (2026-12-30).
- A test that fails only in the loaded Linux gate is a race until shown otherwise: rerun it in the gate image with every core
  busy and print the stacks of what survives. `activation-idle` hid two real leaks this way: an interval armed after an
  `await` without a disposed check, and a lock wait nothing could cancel (2026-12-30).
- Anything the server reads from outside for a run must mark the conversation in `webText` before the start, and must not
  be asked for in bypass mode (2026-12-31, ADR 0032).
- A catalog key is not the model that runs: a local Ollama model is keyed `OLLAMA:<name>` and runs as `local-ollama`.
  Send the server `provider:model` of the catalog entry, never the key (2026-12-30, the Compare judge).
- Raising a limit is not done until the whole path takes the new size: the attachment limit went to 100 MiB while the
  request queue still refused 30 MiB, and every unit test was green. Search for the next cap downstream (2026-12-30).
- `security:check` before a push cannot see alerts the push itself opens: CodeQL runs on GitHub afterwards and does not fail
  the ship. Read the open alerts again after every release (2026-12-30, two alerts from a character range in 1.185.0).
- The sidebar shows a conversation but owns no session, so `clawExtras.threadId()` is undefined there: an extra that needs
  the conversation of the answers on screen uses `answersThreadId()`. The first signed-in run found it; no unit test
  could, because each side was right on its own (2026-12-30).
- A live run against the shared dev stack dies when another agent edits the main folder: the containers compile it as it
  is. Mount the services from a detached worktree that matches the images, and restore them after (2026-12-30).
- `npm audit` learns of an advisory later than OSV-Scanner on GitHub: a green `security:check` can still turn red after the push. A red OSV line in the monorepo means this lockfile needs the same look before shipping (2026-12-30, `js-yaml`).
- Aborting a request that creates something does not undo it: the server finishes and the id is lost. Send it without the signal and delete what comes back (2026-12-31, uploads).
