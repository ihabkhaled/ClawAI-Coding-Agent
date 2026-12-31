# Runtime V2 runs, durable runs, resume and rewind

> The agent loop: a run that plans, calls tools under policy, survives interruptions, can be resumed, and can be rewound.

## Business why

- Runtime V2 turned a chat extension into a coding agent that finishes work on its own. [ROADMAP](../../ROADMAP.md): "0.40.0 release candidate: consolidated model-neutral Runtime V2 studio, including guarded tools, targets, browser, planning, services, durable runs, evidence, enterprise policy, migration, and GA documentation."
- The backend runs the model loop and the extension executes tools locally. "The extension remains a thin client" ([ARCHITECTURE](../../ARCHITECTURE.md)).
- [HANDOVER](../../parity/HANDOVER.md) sets the product goal: the agent "must seamlessly do coding: read, write, update, research and build software the way Claude Code does". Rule 3 of [RULES](../../RULES.md): "Live coding must independently execute the produced artifact. Model narration and tool counts are not completion evidence."
- _Unknown - ask the owner and record the answer._ (Commercial target for agent runs, such as usage share or retention, is not in the repo.)

## Product why

- Problem: real tasks need many steps; a run must not hang, loop, lie about its result, or lose its place after a restart.
- Users: developers handing a task to the agent; people who leave and come back; CI users of the headless CLI.
- How it shows up:
  - A run in the panel with a timeline of tool calls, narration ("Thinking" and the model's own summary), tasks and a final outcome. A message typed mid-run is confirmed or refused with the reason (1.69.0).
  - Effort modes `LOW` to `ULTRA` (`clawAI.effortMode`, default `ULTRA`) that pick a run budget.
  - **Rewind to here** (on a message), **Go Back to an Earlier Message…** (`clawAI.rewindConversation`), **Create Checkpoint** (`clawAI.createCheckpoint`), **Restore a Saved Checkpoint…** (`clawAI.restoreCheckpoint`), **Session Recap** (`clawAI.showSessionRecap`), **Search Run History** (`clawAI.searchRunHistory`), **Open Run Terminal** (`clawAI.openTerminal`).
  - `clawai -p` headless mode with exit codes 0 ok, 1 failed, 2 usage, 3 auth, 4 denied, 5 budget, 6 password change required, 130 aborted (the list in [HEADLESS](../../HEADLESS.md) is the source).
- Acceptance criteria found: a run always ends in a stated state and "never lies" (2026-08-07 commit); a run that uses its whole tool allowance is reported as out of budget (exit 5) and `--auto-continue` carries on (1.89.0).

## How to use

- Settings: `clawAI.effortMode` (`LOW`, `MEDIUM`, `HIGH`, `MAX`, `XHIGH`, `ULTRA`; default `ULTRA`; resource scope) picks the run budget.
  `clawAI.chat.useRuntimeV2` (default `true`, machine scope) is the chat engine switch described below.
- Headless: `clawai -p "<task>"`; flags, events and exit codes are in [HEADLESS](../../HEADLESS.md). Every command id and setting is in the manifest
  (`package.json`) and its titles in `package.nls.json`.
- Code map: `src/core/runtime/` (event reducer, run state, idle and terminal rules), `src/services/runtime-*.ts` (run service, recovery, repetition guard),
  `src/core/durable-run-journal.ts` (journal), `src/core/conversation-rewind.ts` (rewind).

## How it works

- Negotiation: `GET /agent/runtime/protocol?include=start-fields` (authenticated, bodyless). Unknown fields in the
  answer are ignored; a missing or wrong known field still falls back. V2 is chosen only when version 2.0, SSE, capability manifests and ordered events overlap; any expected failure falls back to V1; account/session errors and cancellation stay hard failures ([ARCHITECTURE](../../ARCHITECTURE.md)).
- Run routes ([API_CONTRACTS](../../API_CONTRACTS.md)): `POST /chat-messages/runtime/runs`, `.../runs/:runId/results` (idempotent tool results), `.../steering`, `.../cancel`; deferred tool loading at `.../runs/:runId/tools`. Stream: `/chat-messages/stream/:threadId?protocol=v2&runId=...&generation=...&after=...` for ordered resume from the last accepted sequence.
- Event reducer: one immutable reducer with global event identity, per-run ordering and epochs, replay handling and terminal-state protection (`src/core/runtime/runtime-event-reducer.ts`, 0.18.0 report).
- Effort budget ([RUNTIME_ONBOARDING](../../RUNTIME_ONBOARDING.md)): `LOW` 6 turns, 10 tool calls, 5 min; `MEDIUM` 12, 25, 15 min; `HIGH` 20, 45, 30 min; `MAX` 28, 65, 60 min; `XHIGH` 34, 85, 90 min; `ULTRA` 40, 100, 120 min. `ULTRA` is byte-identical to the budget used before effort modes existed. Tests fail if two modes resolve to the same budget.
- Durable journal: `src/core/durable-run-journal.ts` stores a fingerprint (account, workspace, target, policy, file digest, git head), invocation states `prepared`, `executing`, `committed`, `failed`, `cancelled`, budget usage and a recovery capsule. The store is encrypted and profile-bound ([MIGRATION_0.40](../../MIGRATION_0.40.md)). Files: `src/services/runtime-journal-tracker.ts`, `src/infrastructure/vscode-run-journal-adapter.ts`.
- Resume: Plan mode and the plan revision are recorded in the journal and restored on resume, "tighten-only in both directions" (F048). Active-run resume checks whether a run is still active (1.83.0). `src/services/runtime-run-recovery.ts`, `runtime-recovery-launcher.ts`, `runtime-recovery-policy.ts` classify failures (`malformed-tool-output`, `empty-response`, `discovery-loop`, `timeout`, `gate-failure`, `ambiguous-mutation`) into retry-same, retry-constrained, retry-fallback-model, replan or abandon.
- Guards: a run that repeats the same workspace call is refused on the 3rd identical call and stopped on the 8th as `RUNTIME_RUN_STUCK`; polling tools are not counted (1.102.0, `src/services/runtime-tool-repetition.ts`). An idle stream for `RUNTIME_STREAM_IDLE_MS` = 600000 re-attaches once, then fails as "The run stopped responding".
- Retry rules ([RULES](../../RULES.md) rule 2): only tagged transport or temporary state-store conditions, from the latest event cursor; never terminal, permission, tool, validation, budget or unsafe outcomes.
- Rewind: `POST /chat-threads/:id/rewind` (owner-checked, transactional delete after a message), refused while streaming (`src/core/conversation-rewind.ts`, F059). Checkpoints restore code, conversation or both.
- Attachments ride on the run start as `fileIds`; a run with no attachment sends no `fileIds` at all (1.77.0). Corrected
  2026-12-23: until then the ids were uploaded and handed to the run but left out of the request, so the model never saw
  the file.
- A failed tool tells the model what went wrong, and a malformed request names the valid keys so the model can correct itself (2026-08-07 to 2026-08-12 commits).

## Plain chat on Runtime V2 (on by default since 1.153.0)

- What: with `clawAI.chat.useRuntimeV2` on (the default; `false` is the way back, kept for one release), a plain chat is answered by a V2 run that may only read the workspace.
- Why, business: two chat engines cost twice to keep. This is the first step to retiring the old one without a big switch.
- Why, product: the answer can look into the open project by itself. Why, technical: one protocol, one stream, one policy.
- Before 2026-12-24: only a chat with no attached context, no research, automatic or one chosen model and a short
  request used V2, so the Ask, review and similar commands never did. After: the context, the router mode, what was
  typed and the read-only promise go on the run start, each only when the server names it in `startFields`, so those
  turns use V2 too.
- Added 2026-12-24 (owner: move every case to the new engine), all behind the same switch:
  - Edit commands (fix, generate, tests, docs) run as a V2 run that may write, with the ordinary approvals.
  - `@clawai` in the editor's chat answers through a read-only run.
  - Since 1.155.0 a composer or command agent run also sends a router mode on its start; a server that cannot take it
    keeps the old engine for that run.
  - Web research with a chat or Ask goes to a server that runs it. An agent run with research keeps the old engine,
    because web text in a run that may write is a prompt injection risk.
  - The advisor, the conversation summary, panel questions and the runner hand-off note use a run with no tools, on
    a server that takes one.
- Since 2026-12-25: a request as long as an ordinary message (100,000 characters) and a question in an untrusted
  workspace (no tools) use V2 too, on a server that names `longPrompt` or takes an empty catalog. The SDK image call
  does with `vision.runtimeV2`.
- Still on the old engine: a longer request (over 10,240 bytes on an older server), an edit command in an untrusted
  workspace, an older server, an agent run with web research and media creation.
- Since 2026-12-25 a question that writes nothing is marked as a chat turn, so the server can create files, pictures
  or audio from a typed request and use connected apps, as the old engine does. Before: a V2 run answered such a request
  in text. A server without the `chatTurn` flag keeps these questions on the old engine (reason `chat-features`). Deep
  research is on neither engine here.
- Since 2026-12-25 a change a connected app wants to make asks on a card in the chat panel: app, change, the server's
  preview of what will be sent (the target is in it), then Allow once, Always allow or Deny, confirmed with Answer.
  Before: the change was simply not made. Sent as `approvalCards: true` when the server names it; the card is the
  server's consent request, answered on the route the website uses, so "always" means the same and is taken back there.
  A deleting change never offers "always". Stop refuses; dismissing the card refuses; an unanswered one lapses and
  nothing is changed. `@clawai`, headless, SDK and sub-agent runs show no card: the change is not made unless already
  allowed, and the answer says so. Code: `src/services/runtime-app-approvals.ts`, `backend-app-consents.ts`.
  Not proven on a live server.
- Since 2026-12-30 a server that names `outsideReading` reads a pasted `http(s)://` link for a chat question, and reads an
  attachment too large for the model in parts for any run. The conversation is marked first, so later changes ask. Not
  sent in bypass mode; the command line and SDK send it in `plan` mode only ([ADR 0032](../../adr/0032-outside-reading-is-asked-for-only-after-the-conversation-is-marked.md)).
- How it fails: before the start, the turn falls back and the ClawAI output names the reason. After the start it never
  falls back, because the server may already have billed it; the error is shown instead.
- Old server: one message names the version needed (1.332.9 or newer) and the old engine answers. Nothing is blocked.
  Since 2026-12-25 every chat question also stays there until the server names `chatTurn`; edit commands do not.
  An unreachable server does not trigger it.
- Security: the setting is read from user settings only. The run is offered only local reads (files, git, code
  intelligence, notebooks, knowledge), and any other call is refused before the normal policy, with no approval card.
- Good to know: a V2 chat waits behind an agent run in the same window, runs your configured hooks, is kept in the
  encrypted run journal, and does not yet show a token receipt.
- Not verified: no live server, model or editor was used. Open cases:
  [check list](../../plans/2026-11-29-legacy-chat-retirement-checklist.md).

## Reviewing a file change on the approval card

- What (2026-12-24): a Runtime V2 create, update, patch or delete shows **Review changes** and the list of separate
  changes on its approval card. The right-hand side of the diff is editable; each change can be rejected.
- Why, business: the old engine can only be removed once nothing it gave is missing. Why, product: the reviewer keeps
  the last word on the text. Why, technical: it reuses the old engine's review (`SafeEditService.reviewProposal`,
  `DiffPreviewProvider`, `HunkReviewBoard`) and writes through the same checked transaction.
- Before: the card showed the call's arguments, approve or deny. After: the diff can be read, corrected and partly
  rejected; the model is told which files were changed so it reads them again.
- Applies to every V2 file write that asks, whatever the switch. Where the permission mode does not ask, nothing is
  staged. One such review is open at a time in a window.
- Proof: `tests/unit/runtime-edit-review.test.ts` (fake disk). Not verified in a real editor.

## Several conversations at once (in progress)

- The setting `clawAI.chat.maxConcurrentRuns` (default 2, from 1 to 8) says how many conversations may run at the same time in one window. The server announces its own limit and the smaller of the two wins.
- Each conversation has its own queue key. Two prompts in the same conversation always wait for each other. Prompts in different conversations start together until the limit is full, and the rest wait.
- Changing the setting never stops a running conversation. Lowering it only stops new ones from starting. Raising it starts waiting ones at once.
- Not finished: the run studio still holds one active run and file writes are not yet protected by leases. Until both are in, running two conversations at once is not safe, so keep the setting at 1.
- Not verified live against a real server.

## Decisions

- Generalize one engine rather than add parallel ones (ADR 0004 for flagship stages, see the goals page).
- Never claim success without evidence: a run "can finish, fail readably, or stop - but never lie" (2026-08-07).
- Replay-safe tool dispatch with idempotency keys and receipts (2026-08-02, "enforce replay-safe tool dispatch").
- Errors "that may follow a billed call" are not retried (see billing page).
- The repeated-call guard refuses before it stops, so the model gets a chance to change course (1.102.0).
- The journal, not the in-memory session registry, is the durable record, because the registry is lost on restart (F048).
- Rolling back to a previous VSIX is supported; journals are not copied between profiles ([MIGRATION_0.40](../../MIGRATION_0.40.md)).
- One terminal-event list (`src/core/runtime/runtime-terminal-events.constants.ts`: completed, failed, cancelled,
  blocked) is read by the follow loop, the reducer, `isRuntimeRunEnded` and headless. Why: the loop's own copy lacked
  `run.blocked`, so a denied tool left the editor waiting about 20 minutes, then failing with `RUNTIME_STREAM_IDLE`.
  Before: 3 lists, 1 disagreed. After: 1 list. Reasoning, status, narration and text events never end a run (tested).
  Requested by: owner (Wolverine B2, 2026-11-28). Alternative rejected: leave the loop to end on the local blocked event
  only, because the loop reads the backend stream. Whether the backend itself emits `run.blocked` or closes the stream
  after a denial: _Unknown - ask the owner and record the answer._
- The run-state table (`src/core/runtime/runtime-run-state.ts`, 12 states, 4 terminal) watches accepted events in shadow
  mode since 1.124.0 and changes nothing; enforcing it is the next step. Why shadow first: a wrong table must not be able
  to stop a real run.
- Since 1.124.0: repeated failures with one cause across different calls make the model change strategy and, much later,
  stop the run; sub-agent retries wait first; a denied sub-agent tool is no longer retried; approval answers are kept as
  receipts in the journal. Details and limits: [ARCHITECTURE](../../ARCHITECTURE.md) ("When a run keeps failing",
  "Approval receipts"). Why: the owner asked for an agent that changes approach instead of stopping or looping
  (2026-11-28), with decisions recorded outside the model.

## History

- 2026-11-30 (1.135.0): `run.paused` joined the one terminal list (before: the editor reopened the cleanly closed stream with no delay or bound). A clean close now waits and is bounded; after `RUN_TERMINAL` the stream's ending is reported. Tests: `run-paused-terminal`, `runtime-stream-clean-close`, `shared-meter-contract`.
- 2026-08-02: Runtime Protocol V2 contracts, ordered event reducer, execution host description, negotiation with V1 fallback (0.18.0); model-neutral tool contracts and replay-safe dispatch; 0.40.0 delivery with durable tool execution, bounded sub-agent DAGs and flagship deliveries; 0.40.1 hardening.
- 2026-08-04: truthful target execution and bounded repair context.
- 2026-08-06: always tell the panel how a run ended; show the work; a second prompt waits its turn.
- 2026-08-07: a run finishes, fails readably, or stops; effort levels added (0.54.0).
- 2026-08-08: runs work long enough to finish a feature; rejected dispatches surfaced; oversized tool output recovered.
- 2026-08-15: survive a backend restart; only offer executable tools.
- 2026-08-20: enforce explicit run scope; retry empty provider responses once; resume, parallelize and recover flagship deliveries.
- 2026-09-09: sessions recap (0.78.0); agent-callable end with a pending-interruption safeguard (F031); Plan mode survives resume (0.97.0).
- 2026-09-10: `npm run check:live` proves the agent codes (1.42.0).
- 2026-09-11 and 2026-09-30: headless mode and exit codes (1.44.0, 1.82.0).
- 2026-09-29 and 2026-09-30: "Rewind to here" (1.82.0); active-run resume (1.83.0).
- 2026-10-01: effort budget ending exhausted reports exit 5 (1.89.0).
- 2026-11-01: loops, hung streams and flaky calls stopped (1.102.0).
- 2026-11-28 (1.121.0): a blocked run ends the follow at once (one shared terminal list); run-state table added, not
  wired; end rules and idle window locked by tests (`tests/unit/runtime-event-stream-terminal.test.ts`,
  `tests/unit/runtime-run-state.test.ts`). The new blocked tests failed on the old list and pass now.
- 2026-11-29 (1.124.0): shadow run-state check, no-progress detection, sub-agent retry wait, approval receipts.
- 2026-11-29 (1.125.0): a run resumed after a restart continues and can be cancelled; its before-tool hooks apply.
  Found while adding approval receipts. Details and unproven cases: [ARCHITECTURE](../../ARCHITECTURE.md).
- 2026-11-29 (1.126.0): a run can be steered more than once (messages numbered and queued per run).
- 2026-11-29 (1.127.0): a briefly unavailable provider is retried twice (15 s, 60 s) in the panel; a stuck local read
  fails after 5 minutes without ending the run ([long-sessions-recovery](long-sessions-recovery.md)).

## Tests and evidence

- `tests/unit/runtime-event-reducer*.test.ts`, `runtime-protocol*`, `runtime-negotiation`, `runtime-event-stream-*`: protocol and reducer.
- `tests/unit/runtime-run-service*.test.ts`, `runtime-tool-dispatcher*`, `runtime-invocation-registry*`, `runtime-tool-result`, `runtime-steering-queue`: loop, dispatch, steering.
- Owner decision 2026-12-25 ("move all"): the default is on. Before: opt-in. After: on, with the setting as the way
  back and the automatic fall back to the old engine when the server lacks a start field. One constant,
  `RUNTIME_ENGINE_ON_BY_DEFAULT`, holds the default for the editor and the SDK image call. Not yet proven by a live round
  on this version: the release waits for it.
- Since 1.153.0 a server that has Runtime V2 but not what a turn needs (for example no `chatTurn`) is told to the user
  once per window; before, only a server with no start fields at all was.
- Since 1.153.0 the side question uses the new engine too.
- Since 1.153.0 an answer that a V2 chat built from a connected app, a search or a generated file marks the conversation,
  so later writes and commands ask. Those tools send no event to the editor, so the stored answer is read before a run
  that may write, or before an older-engine edit. The history is paged (100 per page, at most 30; longer counts as
  marked). A read failure asks for that run only, and Stop ends the read. The SDK and command line check a continued
  thread the same way (`markContinuedThread`).
- `tests/unit/runtime-stream-resume.test.ts`, `runtime-stream-idle*`, `runtime-studio-idle-failure`, `resume-run-activity`, `run-lost-continuation`, `runtime-startup-recovery`, `runtime-recovery-policy`, `vscode-runtime-recovery`, `durable-journal-evidence`, `runtime-journal-tracker`, `run-journal-search`.
- `tests/unit/effort-mode.test.ts`, `runtime-studio-effort-budget`, `effort-budget-ending`, `runtime-run-budget`: budgets.
- `tests/unit/conversation-rewind*.test.ts`, `conversation-session-rewind`, `checkpoint*`, `panel-repetition-*`, `repetition-guard`, `repetition-run`.
- Playwright: `rewind.e2e.ts`, `retry.e2e.ts`. Host lane: `tests/extension-host/runtime-tools.cjs` and `real-tools.cjs`. Live API: `tests/live/live-api-runtime.live.test.ts`.
- Live proof, as documented: `0.18.0-delivery-report.md` says "LOCALLY VERIFIED" for the foundation with native macOS and Linux "explicitly outside the evidence". The 1.82.0 to 1.84.0 backend routes "are not covered by any lane in this repository against a live backend" ([TESTING](../../TESTING.md)). Resume of runner-hosted sessions is only workspace-fit checked (F095).

## Known gaps and risks

- F095 resume cloud sessions and F098 hosted runners are PARTIAL and need backend work.
- Tasks do not survive a restart (F015: "needs the run journal to carry them").
- Duplicate guard counts apply to workspace calls, not to every tool; polling tools are excluded by design.
- An agent run with research mode always takes the legacy path (1.77.0). A chat or Ask with research uses V2 only when
  `clawAI.chat.useRuntimeV2` is not turned off and the server runs the research of a read-only run (2026-12-24).

## Open questions

- GAP: Who set the default effort to `ULTRA` and why?
- GAP: Where is the journal retention and deletion policy for users?
- GAP: Who owns the decision to retire V1 once V2 is complete?
- GAP: Is the 600000 ms idle limit a product requirement or a tuning value?

## Review when

- `clawAI.effortMode` or an effort budget in `src/core/effort-mode.ts` changes, or the run-state table in `src/core/runtime/runtime-run-state.constants.ts` starts to be enforced.
- A run route, a terminal event or an exit code changes (update [API_CONTRACTS](../../API_CONTRACTS.md) and [HEADLESS](../../HEADLESS.md) first).

Last verified: 2026-12-24 against version 1.148.0.
