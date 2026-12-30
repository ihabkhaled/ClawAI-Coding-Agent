# Architecture

## Shape

```text
VS Code commands / webview / tree views / status bar
                        |
                 AgentCoordinator
          +-------------+--------------+
          |             |              |
     ChatService   ContextService   SafeEditService
          |             |              |
     BackendClient  VS Code FS     WorkspaceEdit adapter
          |
   ClawAI /api/v1 backend
```

`src/extension.ts` is the composition root. It registers all contributed
commands and views and owns disposable lifetimes. Where every responsibility
lives, with the layer rules and their tests, is the
[module map](../context/module-map.md).

The same source tree is built into three programs: the editor extension
(`dist/extension.js`), the `clawai` command (`dist/headless.mjs`) and the SDK
(`dist/sdk.mjs`), plus a lazy browser-engine file (`dist/playwright-runtime.js`).
The last two never import `vscode`.

## Runtime Protocol V2

Pure contracts under `src/core/runtime` define a strict capability manifest, an ordered event
envelope, protocol selection and the only V2 event reducer. Host facts are mapped by a pure
infrastructure adapter (`vscode-runtime-target-adapter.ts`) from the VS Code UI or extension host
location, remote name, platform, architecture, Trust and workspace URI schemes. Discovery does not
execute commands.

The authenticated agent-service descriptor (`GET /agent/runtime/protocol`) is negotiated only after
profile validation. V2 is selected when version 2.0, SSE, capability manifests and ordered events
overlap, and the server reports `toolExecution: true`. Every expected additive-endpoint failure
selects the legacy V1 chat and reviewed-edit adapter; account or session errors and cancellation
remain hard boundaries. The routes are in [API_CONTRACTS](API_CONTRACTS.md).

## Layers

- `src/core`: pure URL, session schema, state, model catalog, context,
  redaction, SSE, and edit-plan logic. It also holds the run-resilience logic
  shared with the SDK or used by the panel: `repetition-guard*.ts` (identical
  tool-call guard), `retry-classifier*.ts` and `retry-after.ts` (what to retry and
  how long to wait), and `runtime/runtime-stream-idle*.ts` (idle watchdog).
- `src/backend`: runtime contracts and the single authenticated HTTP client,
  including `backend-retry.ts` (opt-in retries: GET only when the caller asks for
  `read`; POST only as `command` with an `idempotencyKey`; allowance 3 tries/20 s
  read, 8 tries/120 s command).
- `src/services`: chat, workflow, model, project/global context, configuration,
  initialization, and edit orchestration. `runtime-tool-repetition.ts` applies the
  repetition guard in `runtime-tool-dispatcher.ts` (3rd identical call refused, 8th
  ends the run as `RUNTIME_RUN_STUCK`); `runtime-studio-execution.ts` turns the idle
  watchdog's failure (`RUNTIME_STREAM_IDLE_MS` = 600000, one re-attach, pending tool
  calls hold the window open) into "The run stopped responding".
- `src/infrastructure`: the tool executors (one per agent tool), the editor adapters (`vscode-*`),
  Playwright, hardened git, plugin and MCP I/O and the state files.
- `src/sdk` and `src/headless`: the agent library and the `clawai` command. They never import `vscode`.
- `src/views` and `src/webview`: editor presentation only. Auto-compaction in
  `prompt` mode is a card in the transcript (`compactionOffer` to the panel,
  `compactionDecision` back); the modal remains for the explicit command and when
  no panel holds the conversation.

Which folder may import which is enforced only in part: `eslint.config.mjs` forbids a value import of
`views` or `webview` from every lower layer (four listed service files are exempt), forbids `vscode` in
`core`, `sdk` and `headless`, and turns on `import/no-cycle`; `tests/unit/sdk-host-free.test.ts` bundles the
SDK and the CLI and fails if the graph reaches `vscode`. The rest ("imports point down") is a convention
with known exceptions, listed in [the module map](../context/module-map.md#layer-boundaries).

Services use structural ports where meaningful, allowing security-critical
logic to run under Node without a VS Code host.

## Data flow

Login creates a `VSCODE` session, stages its token pair, validates the profile
with the staged access token, and then stores tokens in origin-scoped
`SecretStorage`. A candidate backend is not activated until authorization and
profile validation succeed. Authenticated requests attach the access token. A
single shared refresh promise prevents concurrent refresh storms; credential
and account epochs reject late writes after logout or endpoint replacement.

Chat creates or reuses a thread, opens the SSE stream before sending the
message, attributes provider/model events, assembles bounded output, and falls
back to persisted assistant messages if the stream ends without content.

Workspace collection filters paths before reading files, enforces byte/file
budgets, and records a receipt. Project workflows prepend profile-wide rules
and then `.clawai` rules, architecture, and memory.

Edit workflows parse one strict JSON edit plan. A VS Code adapter reads
before-state, opens diffs, captures an in-session backup, and applies a single
`WorkspaceEdit`.

## Ownership boundaries

The backend owns users, sessions, threads, messages, model availability,
entitlements, quotas, routing, provider credentials, and inference. The
extension never imports parent-monorepo code and never connects to service
databases or RabbitMQ.

## Technical reference moved from the README

The Marketplace README was rewritten for ordinary users. The developer-facing
text it used to carry is kept here.

### Runtime foundation

Since version 1.83.0 the extension has delivered the model-neutral Runtime Protocol V2 studio. Bounded
workspace, command, process, Git, container, database, quality, browser,
planning, service, journal, and evidence capabilities share one ordered,
policy-controlled execution loop. An unavailable or incompatible additive
endpoint keeps the supported V1 chat and reviewed edit workflow active.

The extension remains a thin client. Authentication, entitlements, quotas,
thread history, provider credentials, routing, inference, and audit records stay
in the ClawAI platform.

### Connection, sessions and backend origins

The connection screen offers **Local** (`BACKEND_LOCAL_URL` in `src/core/configuration.ts`), **Cloud**
(`https://claw-ai.co`, the default), and **Custom** for the backend and the frontend
separately. `/api/v1` is added automatically; a pasted trailing `/api/v1` is
removed. Credentials are entered only in the web app; the extension receives a
one-time authorization code and stores the resulting tokens in VS Code
`SecretStorage`. The full workbench appears only after this succeeds.

Backend and Frontend are chosen independently. **Local** resolves both to the local
development origin. **Cloud** resolves both to `https://claw-ai.co`, the
hosted deployment that serves the API and the web app from one origin under a
publicly trusted certificate. **Custom** takes any other ClawAI origin.

Sessions are stored per backend origin, so Local and Cloud each keep their own
credentials. Switching lanes disconnects the current one and restores the other
if it was already authorized; it never deletes the session you left.

Do not include credentials, tokens, query strings, or fragments in the URL.
Plain HTTP is accepted only for `localhost`, `127.0.0.1`, `::1`, or
the local development host (`loopbackHosts` in `src/core/configuration.ts`). Every non-local backend must use HTTPS. The extension validates
every backend response at runtime and refreshes an expired session once before
retrying the request.

### Edit workflow pipeline

Read-only workflows return analysis in chat. Edit workflows require the backend
to return a bounded, validated edit plan. The extension rejects absolute paths,
parent traversal, `.git`, environment files, credential-like paths, malformed
operations, and oversized plans.

For every valid plan, the extension:

1. freezes the selected workspace root and stages before/after diff previews
   from the live editor buffer without opening files;
2. offers an explicit **Review changes** action and requests approval inside the
   ClawAI workbench when required;
3. checks Workspace Trust, canonical path containment, and the reviewed
   before-state again;
4. rejects stale reviews or applies one atomic `WorkspaceEdit`;
5. runs validated development commands in a visible, cancellable task terminal;
6. offers a session-scoped undo (up to twenty applied changes deep, until the
   workspace folder changes).

The permission mode is `clawAI.permissionMode`: `PLAN`, `ASK` (default), `AUTO_EDIT`,
`AUTONOMOUS_SCOPED`, `ENTERPRISE_LOCKED` and `BYPASS_PERMISSIONS` (shown as Plan, Ask, Auto, Full, Strict and
Bypass permissions; the last asks nothing except before destructive, administrator and production actions, and needs one confirmation, see [SECURITY](SECURITY.md#bypass-permissions)). A workspace
setting can only make it stricter, and an organization ceiling can only narrow it. In the reviewed-edit
flow the first routine context or edit-generation prompt offers **Always allow in this workspace**; that
consent survives reloads for the same trusted workspace. In Runtime V2 each operation's decision per mode
is the generated [PERMISSION_MATRIX](PERMISSION_MATRIX.md): for example `workspace.command.run` is allowed
without asking only in Full, and `workspace.shell.run` always asks. No mode bypasses Workspace Trust,
secret and path exclusions, command validation or cancellation
([SECURITY](SECURITY.md)).

### Context and `.clawai`

Workspace context is size- and file-bounded, excludes binary content, applies
VS Code and `<workspace>/.clawai/ignore` patterns, and always denies common secret paths.
The **Context** view shows exactly what was included, excluded, and truncated.
**ClawAI: Initialize .clawai** creates the documented project structure without
overwriting existing files. Global guidance (Open Global Rules / Open Global
Skills) is read before project rules. Named sub-agent presets live in
`<workspace>/.clawai/agents/agents.json`; a sub-agent graph can reference one by name. A
message may contain `path:L-L` to pull an exact line range of a workspace file
into context. An attachment whose name looks like it stores credentials (`.env`,
`id_rsa`, `passwords.csv`) is refused by name. See
[the `.clawai` specification](CLAWAI_FOLDER_SPEC.md).

### Settings reference (defaults)

| Setting                      | Scope       | Default                                                                                                       |
| ---------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| `clawAI.backendUrl`          | machine     | `https://claw-ai.co`                                                                                          |
| `clawAI.backendEnvironment`  | machine     | `CLOUD` (`LOCAL`, `CLOUD`, `CUSTOM`)                                                                          |
| `clawAI.frontendEnvironment` | machine     | `CLOUD` (`LOCAL`, `CLOUD`, `CUSTOM`)                                                                          |
| `clawAI.requestTimeoutMs`    | machine     | `60000`                                                                                                       |
| `clawAI.permissionMode`      | resource    | `ASK`                                                                                                         |
| `clawAI.effortMode`          | resource    | `ULTRA` (`LOW`, `MEDIUM`, `HIGH`, `MAX`, `XHIGH`, `ULTRA`)                                                    |
| `clawAI.modelEffort`         | resource    | unset (`MINIMAL`, `LOW`, `MEDIUM`, `HIGH`, `XHIGH`, `MAX`)                                                    |
| `clawAI.speedMode`           | resource    | `1X` (`1X`, `1.5X`, `2X`)                                                                                     |
| `clawAI.routingMode`         | resource    | `AUTO` (`AUTO`, `MANUAL_MODEL`, `LOCAL_ONLY`, `PRIVACY_FIRST`, `LOW_LATENCY`, `HIGH_REASONING`, `COST_SAVER`) |
| `clawAI.agentMode`           | resource    | `AUTO` (`AUTO`, `PLAN`)                                                                                       |
| `clawAI.loadKnowledge`       | resource    | `true`                                                                                                        |
| `clawAI.selectedModel`       | resource    | empty                                                                                                         |
| `clawAI.maxContextBytes`     | resource    | `200000`                                                                                                      |
| `clawAI.maxContextFiles`     | resource    | `40`                                                                                                          |
| `clawAI.exclude`             | resource    | `.git`, `node_modules`, `dist`, `build`, `coverage`, `.env*`, `*secret*`, `*credential*` globs                |
| `clawAI.historyLimit`        | window      | `50`                                                                                                          |
| `clawAI.zeroDataRetention`   | application | `false`                                                                                                       |
| `clawAI.commandSandbox.mode` | machine     | `auto` (`off`, `auto`, `bubblewrap`, `seatbelt`, `docker`)                                                    |

`package.json` is authoritative for the full list (84 `clawAI.*` settings at 1.148.0). Secrets are
deliberately not settings. Settings are read through `ConfigurationService` and, for feature
settings, `userSetting()` in `src/services/feature-settings.ts`; a repository value never widens a
user-scope setting (the list of restricted settings is `capabilities.untrustedWorkspaces` in
`package.json`).

### Development

```bash
npm ci --ignore-scripts
npm run check
npm run test:host
npm run test:playwright
npm run package
```

Press `F5` to launch the Extension Development Host. CI (`.github/workflows/ci.yml`) runs seven jobs:
Version, Quality (format, locale check, lint, typecheck, path scan, inventory, package audit), Unit and
coverage, Extension host (real VS Code under `xvfb-run`), Webview end-to-end (Playwright), Runtime
dependency audit, and Package VSIX, which needs the other six and produces the VSIX, the SBOMs and the
provenance. The Release workflow then publishes. Architecture, API, security, test, publishing, UX and
UAT references live in this `docs/` folder; the current version is `package.json` `version` (see
[ROADMAP.md](ROADMAP.md) and [PUBLISHING.md](PUBLISHING.md)).

## Modules added in 1.81.0 to 1.83.0

Layering is unchanged: pure logic and schemas in `src/core` (and `src/core/mcp`,
`src/core/runtime`), `vscode`-free HTTP in `src/backend`, orchestration in
`src/services`, host adapters and tool executors in `src/infrastructure`. A new
tool is a schema and policy in `core`, an executor in `infrastructure`, and a
registration in `services`. Every executor is reached only through the Runtime
V2 policy gate; none is a second path to a process, file or network.

| Capability                             | Pure logic (`src/core`)                                                                                             | Adapter / service                                                                                                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Agent mailbox (`runtime.messages`)     | `agent-mailbox*.ts` (bounded: 2,000 chars, 50 unread, 300 total)                                                    | `src/infrastructure/agent-mailbox-tool-executor.ts`                                                                                                                                                                |
| Scheduler (`runtime.schedule`)         | `scheduled-task*.ts` (20 tasks, 5-minute floor, 100-run cap)                                                        | `infrastructure/schedule-{store,tool-executor}.ts`, `src/services/scheduled-task-service.ts` (one disposable timer)                                                                                                |
| Session worktree                       | `session-worktree*.ts`                                                                                              | `src/infrastructure/worktree-tool-executor.ts` (enter/exit/status)                                                                                                                                                 |
| MCP client (`runtime.mcp`)             | `core/mcp/*` (config, JSON-RPC, protocol, OAuth PKCE, allow/deny policy)                                            | `infrastructure/mcp/*` (stdio and streamable-HTTP transports), `services/mcp-{registration,server-registry,oauth-service}.ts`                                                                                      |
| Plugins and marketplaces               | `plugin-{manifest,marketplace,git-marketplace,path,mcp,agents,marketplace-policy}*.ts`                              | `infrastructure/plugin-{archive,download,git-clone}.ts`, `services/plugin-{store,marketplace-service,commands}.ts`, `src/views/plugin-tree-provider.ts`                                                            |
| Sandboxed shell                        | `command-sandbox*.ts` (mode choice, argv wrappers, credential-path list)                                            | `infrastructure/{command-sandbox-host-probe,vscode-command-sandbox,sandboxed-background-launch}.ts`                                                                                                                |
| Deferred tools (`runtime.tool_search`) | `core/runtime/runtime-deferred-tools*.ts`                                                                           | `src/infrastructure/tool-search-tool-executor.ts`, `BackendRuntimeClient.loadTools`                                                                                                                                |
| Agent SDK and headless CLI             | `headless-outcome*.ts` (exit-code contract)                                                                         | `src/sdk/*` (`createAgent`, no `vscode` import), `src/headless/*` (`clawai -p`); built to `dist/sdk.mjs`, `dist/sdk.d.mts`, `dist/headless.mjs`                                                                    |
| Remote control, runners, channels      | `remote-command-policy*.ts`, `runner-prompt-policy*.ts`, `channel-*.ts`, `cloud-session-command*.ts`, `routine*.ts` | `backend/{agent-remote,device-pairing,remote-job,remote-session,channel,routine}-client.ts`, `services/{remote-command-loop,runner-prompt-executor,channel-inbox-watcher,device-pairing-flow,routine-commands}.ts` |
| Artifact publish                       | `artifact-publication*.ts` (scrub, secret re-scan, binaries refused, 1 MiB)                                         | `src/infrastructure/artifact-tool-executor.ts`, `src/backend/artifact-client.ts`, `src/services/backend-artifact-publisher.ts`                                                                                     |
| Zero data retention                    | `zero-retention*.ts` (posture: setting or org ceiling of 0 days)                                                    | `src/backend/zero-retention-guard.ts` on every request, `src/services/zero-retention-controller.ts`                                                                                                                |
| OTLP metrics and spans                 | `otlp-{export,metrics}*.ts`, `run-telemetry*.ts`, `telemetry-headers*.ts`                                           | `infrastructure/otlp-{observability-sink,post}.ts`, `services/{otlp-sink-factory,telemetry-header-store}.ts`                                                                                                       |
| Pull request and review                | `pull-request*.ts`, `code-review*.ts`, `review-target*.ts`                                                          | `infrastructure/{pull-request,review}-tool-executor.ts` (via `gh`), `services/pull-request-{service,monitor-service}.ts`                                                                                           |
| Security scan                          | `dependency-audit*.ts`, `sarif*.ts`, `staged-secret-scan*.ts`                                                       | `infrastructure/{dependency-audit,sarif-import}-tool-executor.ts` (osv-scanner, npm audit, pip-audit)                                                                                                              |
| Usage                                  | `usage-{report,attribution}*.ts`                                                                                    | `src/backend/usage-breakdown-client.ts`, `services/show-usage-{command,account,attribution}.ts`                                                                                                                    |

Notes that are not obvious from the tree:

- **Three build outputs and a lazy file.** `esbuild.mjs` bundles `src/extension.ts` to
  `dist/extension.js`, `src/headless/headless-main.ts` to `dist/headless.mjs`
  and `src/sdk/index.ts` to `dist/sdk.mjs`, `scripts/emit-sdk-types.mjs`
  writes `dist/sdk.d.mts`, and `playwright-core` is bundled apart as
  `dist/playwright-runtime.js`, required on the first browser use. The SDK and headless bundles must never import
  `vscode`; they share `src/backend` through structural requester ports.
- **Organization guardrails are served, not signed.** The organization policy
  (`rules`, `trust`, `mcpServers`, `allowedPluginMarketplaces`) is read from
  `GET /agent/organizations/policy/effective` and evaluated by
  `src/core/policy-v2.ts` as a ceiling. Every field narrows; none widens.
- **Deferred tools keep the catalog hash stable.** `runtime.tool_search` sends
  full definitions to `POST /chat-messages/runtime/runs/:runId/tools`; the
  effective catalog hash returned is recorded, the admitted hash is not changed.
- **Plugins never run code on their own.** A plugin's MCP servers are recorded
  by the plugin manifest and started only by the MCP client, so the MCP policy
  and per-call approval still apply.
- **Zero retention is client-side first.** `retentionRequestHeaders` refuses
  upload, artifact publish, share, Compare, branch and file-creation export requests before they leave the
  machine ([API_CONTRACTS](API_CONTRACTS.md#zero-data-retention-on-the-wire)) and
  sends `X-Claw-Zero-Retention: 1` on the rest; redaction after the turn is the
  backend's half.
- **Remote work always passes local policy.** Remote-control commands go through
  `remote-command-policy` (an allowlist of read-only commands that runs with no local prompt, shell
  operators refused; everything else waits for local approval); runner prompt jobs go through `runner-prompt-policy`
  (categories read/git/write/command, refusal exit code 126).

## Modules added 2026-12-05

Editor only; none is exported by the SDK or offered by the command line.

| Capability                              | Pure logic                                                                                                        | Adapter / service                                                                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Read-only SSH (`ssh.read`)              | `src/core/ssh-read-command.ts`, `src/core/ssh-read-inventory.ts`                                                  | `src/infrastructure/ssh-read-tool-executor.ts`, `src/infrastructure/ssh-read-process.ts`, `src/infrastructure/ssh-read-inventory-file.ts` |
| Contract checks (`workspace.contract`)  | `sdk/contract-import.ts`, `contract-openapi.ts`, `contract-postman.ts`, `contract-runner.ts`, `contract-check.ts` | `infrastructure/contract-tool-executor.ts`                                                                                                |
| File sub-agents (`.clawai/agents/*.md`) | `core/file-agent.ts`                                                                                              | `services/file-agent-catalog-service.ts`, `sub-agent-file-choice.ts`, `infrastructure/vscode-file-agent-source.ts`                        |
| MCP approval detail and binding         | `core/mcp/mcp-fingerprint.ts`                                                                                     | `infrastructure/mcp/mcp-launch-description.ts`, `services/mcp-server-registry.ts`                                                         |
| Private selector choices                | `core/organization-permission-floor.ts`                                                                           | `services/configuration-service.ts` (`workspaceState`)                                                                                    |

`ssh.read` and `workspace.contract` are opt-in registrations (`services/runtime-studio-opt-in-tools.ts`): always
registered, offered only when switched on, and each call checks the switch again.

## Webview: which panel gets which run

A tab receives only the runs it owns; the sidebar receives all. A prompt sent from the sidebar is
announced to the new tab as a turn before any of its events.

## Webview extras

The panel loads its add-ons from `CHAT_EXTRAS` (`src/webview/chat-extras.ts`), in this order: `answer-rich`, `context-meter`, `goal-mode`, `browser-evidence`, `hunk-review`, `model-team`, `prompt-improver`, `chat-navigation`, `next-prompt`, `conversation-branch`, `editor-readers`, `slash-commands`, `tool-timeline`, `tool-detail`, `tool-live`, `pickers`, `turn-summary`.
Each has a host file in `src/webview/extras/` and a script in `media/extras/`. `answer-rich` draws finished
answers: the host (`core/answer-rich-view.ts`) reads Markdown, tables (`core/answer-table.ts`), links
(`core/answer-inline.ts`, `core/answer-link.ts`), diagrams and formulas into parts, and gives every block the direction
of its own words (`core/answer-direction.ts`, `core/text-direction.ts`); a click on a link goes back to the host,
which checks the address again. A ```chart fence becomes the same shapes a diagram uses (`core/answer-chart.ts`).
`answer-attachments` reads, on the host, the sources and made files stored beside saved answers
(`core/answer-attachments.ts`, `services/answer-file-open.ts`) and draws them under each answer. The sidebar owns no session, so the host tells it
which conversation it holds (`sidebarThread`, `webview/sidebar-conversation.ts`). `pickers` draws the history and model
lists over the existing `<select>` controls; `turn-summary` draws "Worked for" and the changed-files box, and the host
(`services/features/review-all-changes-feature.ts`) answers it with counts from `core/turn-summary.ts`.

## Run lifecycle: how a run ends

A run ends on exactly five events, listed once in `src/core/runtime/runtime-terminal-events.constants.ts`:
`run.completed`, `run.failed`, `run.cancelled`, `run.blocked` and `run.paused` (how the backend ends a run it
refused for credit; there is no resume route). The stream follow loop, the reducer,
`isRuntimeRunEnded` and headless mode all read that list. Reasoning, status, narration and text events never end a run;
they only keep the idle window open (heartbeats do not). Idle window: 10 minutes, one re-attach, then
`RUNTIME_STREAM_IDLE`; a pending tool call holds it open.

`src/core/runtime/runtime-run-state.ts` holds a transition table for twelve states (CREATED, PLANNING, RUNNING,
WAITING_TOOL, WAITING_APPROVAL, RECOVERING, VERIFYING, PAUSED, COMPLETED, FAILED, CANCELLED, BUDGET_EXHAUSTED; the last
four are terminal). Since 1.124.0 it checks each event `ExtensionState` accepted, in shadow mode only
(`runtime-run-state-shadow.ts`): nothing is rejected, reordered or changed. An illegal transition is written to the
output log with ids, sequence, event type and states, at most 20 per run. Sub-agent and headless runs are not watched.
The reducer's five statuses map onto the table (blocked to FAILED, the budget failure code to BUDGET_EXHAUSTED).

### When a run keeps failing

- No progress across different calls (`runtime-no-progress.ts`, applied to every failed result in
  `runtime-tool-dispatcher.ts`): failures are matched on tool, error code and the message without ids, times and random
  names, over the last 40 calls since a successful change. The 4th match tells the model to change strategy, the 8th to
  drop the approach, and the 16th ends the run as `RUNTIME_RUN_STUCK`. A run may spend 24 such warnings in total.
  Denials, cancellations and timeouts are not counted; tools outside the repetition guard only get warnings. The CLI and
  SDK use the same check (`sdk/repetition-guard.ts`) and say that the calls failed for one reason. The panel's stuck
  message still says "the same call" although the calls may differ.
- A sub-agent retry waits first (`backoffMs`, at most half the task's remaining time). The task keeps its slot and file
  lease while it waits, and cancel or abort clears the timer. A denied or cancelled tool call ends a sub-agent task as
  blocked and is never retried.

### A provider that is briefly unavailable

The server already retries a transient provider error within a few seconds. When the run still ends with
`CLOUD_PROVIDER_UNAVAILABLE` or `CLOUD_PROVIDER_EMPTY_RESPONSE`, the editor (`runtime-studio-retry.ts`) and the CLI
and SDK (`agent-run-fallback.ts`) wait 15 s,
then 60 s, and starts a new run on the same thread with a continuation prompt and its own request id. The wait list is
the bound. It runs only on the last model of the fallback chain, since an earlier one switches instead. Only a
`run.failed` with one of those codes counts; a thrown error, any other code and a cancel end at once. The held-back
failure is never shown unless it is the last one. Like the model fallback, it relies on the continuation prompt to not
repeat finished steps: a provider fails during a model turn, when no tool is running. The CLI and SDK also skip a wait
that does not fit in the run's deadline. A circuit breaker (`core/provider-circuit.ts`) pauses a provider that keeps
failing; see [Provider outages](wiki/features/provider-outages.md).

### Starting programs

Every entry point locks Windows program lookup first; `cross-spawn` is reached only through
`infrastructure/spawn-from-path.ts`. See [SECURITY](SECURITY.md), "A project never supplies the programs the agent
runs".

### Patterns and untrusted text

Nothing from outside becomes a regular expression except the model's search pattern, which runs under a time limit.
See [SECURITY](SECURITY.md), "Text and patterns from outside never freeze the editor".

### The agent browser's network

The editor and command-line browsers start behind one egress proxy; the editor adds a list of allowed origins that
is replaced on every call (`browser-session-egress.ts`). See [SECURITY](SECURITY.md), "The agent browser and your
network".

### Connections that follow a check

A guard returns the addresses it judged (`ConnectionPin`) and the request connects only to them. HTTP goes through
`sdk/pinned-fetch.ts` (`node:http`, so the editor's proxy support applies); `http.request` sends through
`sdk/http-tool-send.ts` with the same lookup and peer check (`sdk/pinned-connection.ts`); `git` goes through the
egress proxy (`infrastructure/plugin-git-pinning.ts`). Both HTTP senders compare the peer before the first byte,
and skip the comparison only when a proxy carries the request: the editor's `proxy` event says so, or the request was
sent to Node's environment proxy on purpose (`sdk/node-env-proxy.ts` decides that route once; nothing predicts what
the runtime would choose, and a pinned request never reaches `fetch`). See
[SECURITY](SECURITY.md#how-a-connection-is-pinned).

### A read that never answers

Tool calls were bounded only by the whole run budget. A read of `workspace.files`,
`workspace.intelligence`, `knowledge.context` or `workspace.scan` now has its own 1 minute limit
(`RUNTIME_READ_TIME_LIMIT_MS` in `runtime-tool-time-limit.constants.ts`). It starts after policy and approval. At the limit the call fails with
`TOOL_TIME_LIMIT` (retryable) and the run stays active; the executor is aborted, and if it ignores that, its late
answer is dropped. Only reads have a limit, because an abandoned change could still happen afterwards. The run
deadline and Stop work as before.

### A run resumed after a restart

Until 1.125.0 a resumed run failed on its next event, and cancelling it never reached the backend: both the run
service and the new window started with no record of the run. Both are now opened at the journal's cursor
(`runtime-resumed-run.ts`). Sequence order, epochs, payload shape, terminal state and replay checks are unchanged,
and a new run is validated exactly as before. Only a resumed run may refer to history before the cursor: the one turn
that was open, and the tool calls the journal lists, each within what the journal proves. A call the journal already
lists is never run again. The resumed run applies the same before-tool hooks as a new one.

Not proven, because it depends on the backend: that no earlier turn receives text after a new one opens; what happens
when the restart came before a call's result was sent (expected: the run waits until the idle timeout); and local
budget usage after a restart if the backend sends no budget events (the backend still enforces its own limits).
Steering: until 1.126.0 a second message in one run was refused (the editor always sent the same number). Messages are
now numbered and queued per run (`runtime-steering-sender.ts`). A resumed run that was steered before the restart can
still have its first new message refused, because this window does not know the server's count.

### Approval receipts

Each answer to an approval card is recorded in the run journal (`approvalReceipts`: invocation id and hash, tool and
operation, decision, time, and the expiry of an approval; no arguments, paths, prompts or tokens; the newest 200 are
kept). It is a record only: nothing reads it to allow anything, and `runtime.journal save` can neither add nor erase
one. If the write fails, the user's decision still stands. Only the policy adapter's cards are recorded; Git commit,
pull request, database, browser and elevation prompts add none of their own. Version 1.123.0 and older cannot read a
journal that holds receipts. Since 1.124.0 one unreadable journal no longer hides the others.

### What an approval card shows for an MCP call

The card for `runtime.mcp call` names the server and the tool in its headline and on its first lines, then lists the
targets found inside the call's own arguments (the host of every http(s) address, and any value under a key such as
`path`, `file`, `repo` or `branch`; ten at most), then every argument, then the fingerprint. Secrets show as `[REDACTED]`.
A line longer than 600 characters is cut with a note of how much was left out, the card is marked `truncated`, and the full
text opens in the editor. Right-to-left and zero width characters in any card text are spelled out as `\u{...}`, so a name
cannot reorder or hide what is shown.

## Where the code and tests are

- Composition: `src/extension.ts`; tests `tests/unit/activation-idle.test.ts`, `tests/extension-host/` (real host).
- Layer rules: `eslint.config.mjs`; `tests/unit/sdk-host-free.test.ts`, `tests/unit/sdk-lazy-imports.test.ts`.
- Module families and who tests them: [module map](../context/module-map.md).
- Run lifecycle: `src/core/runtime/` with its tests in `tests/unit/runtime-*.test.ts`.

Review when: a layer, a bundle, a default setting or a run limit changes. Last verified: 2026-12-24 against
version 1.148.0 (settings from `package.json`, limits from the `*.constants.ts` files named above).
