# Retiring the old chat engine (V1): check list

Owner decision, 2026-11-28 (Ihab): keep the old chat engine working now; remove it once Runtime V2 covers research and
every chat case. This is the check list that decision asked for. It was built by reading the code on 2026-11-29. Nothing
here is removed yet. State per case, updated 2026-12-23: see [Where each case stands](#where-each-case-stands-2026-12-23).

"V1" means a turn sent as `POST /chat-messages`. "V2" means a Runtime V2 run (`/chat-messages/runtime/runs`).

## What still uses V1

| #   | Case                                                                        | Where                                                                                                                                                                                        | V1 can be dropped when                                                                                                                                   | Needs the backend                                         |
| --- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | The panel's chat send (any prompt that is not an agent run or a comparison) | `src/webview/chat-view-provider.ts` (`handlePromptMessage`), `PromptExecutionService.send`                                                                                                   | A V2 run can answer a plain chat turn with the chosen context mode, attachments and model                                                                | Context has no carrier in the V2 run start                |
| 2   | The Ask commands (selection, file, workspace)                               | `clawAI.ask*` in `src/extension.ts`, same `send` path                                                                                                                                        | Same as case 1                                                                                                                                           | Same as case 1                                            |
| 3   | Web research chosen in the composer                                         | `src/services/run-queued-agent.ts` (`requiresLegacyPayload`), `researchMode` on the message                                                                                                  | The V2 run start carries a research mode, or the product decides the `workspace.web` tool replaces the mode                                              | Yes for a carrier; a product decision for the other route |
| 4   | Edit workflow commands (reviewed edit plan)                                 | `AgentCoordinatorWorkflowActions.runEdit`, `AgentRunService`                                                                                                                                 | V2 gives the same guarantees: validated edits, one repair, diagnostics rounds, diff review, one atomic apply. Each one needs a test on the V2 path first | Not known                                                 |
| 5   | Read-only workflow commands (explain, review and similar)                   | `PromptExecutionService.runReadOnly`                                                                                                                                                         | A V2 run can be limited to reading, and the result is shown the same way                                                                                 | Not known                                                 |
| 6   | Plan mode inside the V1 workflow                                            | `AgentRunService.runPlan`                                                                                                                                                                    | The V2 Plan permission mode is proven to write nothing, with the same plan output                                                                        | No                                                        |
| 7   | A backend without a usable protocol 2.0                                     | `selectRuntimeProtocol` (`unsupported-version`, `unsupported-transport`, `missing-foundation-feature`, `tool-execution-unavailable`), plus `endpoint-unavailable` and `malformed-descriptor` | A minimum backend version is chosen, and an older server gets a clear "update your server" message in all 13 locales                                     | Yes: self-hosted installs                                 |
| 8   | Two conversations generating at once                                        | `agentConcurrencyKey` in `src/services/agent-coordinator-runtime.ts`                                                                                                                         | V2 can run more than one run per extension host, or the product accepts one at a time                                                                    | The server's `maxActiveRuns` limit                        |
| 9   | One-shot helper calls: advisor, conversation compaction, session hand-off   | `backend-advisor.ts`, `conversation-compaction.ts`, `session-handoff.ts`                                                                                                                     | A decision: keep the plain message endpoint for helpers, or give them a V2 form                                                                          | Decision first                                            |
| 10  | The SDK's image reading call                                                | `src/sdk/vision-port-http.ts`                                                                                                                                                                | Same decision as case 9                                                                                                                                  | Decision first                                            |

Comparison lanes use `/chat-messages/parallel`. That is its own endpoint and feature; decide whether "V1" includes it.

## Where each case stands (2026-12-24)

Owner decision, 2026-12-24 (Ihab): move everything to the new engine; remove the old one only when very many checks
show nothing uses it. Nothing is removed and the default is not flipped yet.

The client sends each new field or shape only when the server names it in `startFields` of the protocol answer, so an
older server gets the request it always got. A run that may search or may have no tools is **server written, not
released**. Everything below is proven with fakes only: fake server, model, editor and disk.

| #   | State                                            | What moved                                                                                                                                                                                             | What is still missing                                                                                          |
| --- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| 1   | Done with fakes                                  | Chat context goes beside the prompt, a router mode goes with `AUTO`, the run is read-only on both sides                                                                                                | A live round. Still V1: a request over 100,000 characters (over 10,240 bytes on a server without `longPrompt`) |
| 2   | Done with fakes                                  | The Ask commands take the same route                                                                                                                                                                   | A live round                                                                                                   |
| 3   | Server written, live round pending               | Research is sent only with a read-only run (chat and Ask), when `startFields` names `research`, `readOnly` and `emptyReadOnlyCatalog`. A run that may write keeps V1                                   | The server release, then a live round. Agent runs with research and deep research stay on V1                   |
| 4   | Done with fakes                                  | Edit commands run on V2; the approval card has the editable diff and keep or reject per change; command output goes back to the model; the "ONE FILE ONLY: small patch" refusal applies to every write | A live round and a real editor. Differences below                                                              |
| 5   | Done with fakes                                  | Read-only workflow commands                                                                                                                                                                            | A live round. The turn is not added to the session usage list                                                  |
| 6   | Client done                                      | Plan mode writes nothing on V1 or V2 (parity test)                                                                                                                                                     | A live comparison of the plan text                                                                             |
| 7   | Decided                                          | A server without `startFields` is told in one sentence that version 1.332.9 or newer is needed; the old engine answers while the switch exists                                                         | Translations of the sentence; the date the old engine goes                                                     |
| 8   | Client done                                      | Conversations run together                                                                                                                                                                             | A live check with two conversations                                                                            |
| 9   | Server written, live round pending               | Advisor, conversation summary, panel questions and the runner hand-off note use a read-only run with `toolDefinitions: []` when the server names `emptyReadOnlyCatalog`                                | The server release, then a live round                                                                          |
| 10  | Client done behind an option, live round pending | The SDK asks as a run with no tools and `fileIds` when `vision.runtimeV2` is on and the server takes one; off by default                                                                               | A live round, then turn the option on                                                                          |

### 2026-12-25: what moved, and the check that compares both engines

- Long request. Before: over 10,240 bytes stayed on V1, and a request over 50,000 characters that did reach V2 failed
  after the run was admitted, because the run journal refused it. After: a server that names `longPrompt` takes as much
  as an ordinary message (100,000 characters), and the journal keeps the same.
- Untrusted workspace. Before: always V1. After: a question (chat, Ask, `@clawai`) is a read-only run with no tool,
  on a server that takes an empty catalog. Edit commands are unchanged. Not proven in a real untrusted window.
- SDK image reading: see row 10.
- `tests/integration/engine-parity.test.ts` sends each kind of request on both engines to one scripted model and
  compares the answer, the failure, and what reached the model: context, route and model, attachments, web research,
  continue, two chats at once, stop, long requests, no-tool runs, one-question calls, `@clawai`, older servers.
  `tests/unit/vision-port-runtime.test.ts` does the same for the SDK image call. Run both with
  `npx vitest run engine-parity vision-port-runtime`. No paid call. It proves the client and the wire, not the server.
- Two differences it records: an empty reply shows an empty answer on V1 and a sentence on V2; a failed V2 run adds
  the error code in brackets.
- Not compared, because V1 never had them: tool calls, resume, sub-agents. Their own tests cover them.

### Files, connected apps and media (2026-12-25)

Before: a V2 run called the model directly, so "make me a PDF" got a text answer. After: a question that writes nothing
is started with `chatTurn: true` and the server runs chat's own file step, connected apps and media tools for it. A
server that does not name `chatTurn` keeps the question on V1 (`chat-features`). Proven with fakes only.

Still not on V2: Deep research (the extension offers it on neither engine), media for a model that cannot call tools,
"save this to my context". Since 2026-12-25 a connected app change asks on a card on V2 in the chat panel
(`approvalCards`), proven with fakes only; V1 still has no card, so there the change is not made.

Also still on V1: an agent run with web research (the server searches only for a read-only run), media creation
(`backend-media-creation.ts`, `src/sdk/media-creation-http.ts`) and comparison (`/chat-messages/parallel`).

### Web text and runs that may write

- Decided 2026-12-24: the server searches only for a read-only run. Web text in a run that may write is a prompt
  injection risk, because a permissive mode applies changes without asking. Before: the client also sent research with
  an agent run on a server that ran it (never released). After: an agent run with research selected keeps V1, so the
  research is not lost. A separate read-only research step was not chosen: it would carry web text into the writing run.
- Open risk, not fixed: the client marks no run as untrusted. On V1 the server puts web text into the answer that
  becomes the edit plan, and Autonomous Scoped and Bypass apply it without asking (other modes ask for the diff;
  protected and external files always ask). A later write run in the same conversation also carries an earlier
  research answer in its history, unmarked. Only platform connection calls are always sent as tainted.

### What differs on V2 for edit commands (row 4)

- One kind of change per tool call: a create and an update arrive as two approvals, not one atomic apply.
- The command diagnostics are not capped at two rounds; the run budget bounds them.
- The "ONE FILE ONLY: small patch" refusal is the same rule, but it runs when the approved call is written, so the
  card can be answered before the write is refused.
- The result is the model's answer and the activity list, not the applied-plan receipt with its undo button. Undo is
  still in "Review all changes".

### Two faults an earlier pass found and fixed

- **Every installed version fell to V1** (2026-12-24). The server added `startFields` to the protocol answer and the
  client parsed it strictly. The client now ignores unknown fields, treats one of the wrong type as not offered, and
  asks for `startFields` with `?include=start-fields`; the server sends them only then.
- **A read-only run would have refused every file read.** The sent catalog of a read-only run now declares `inspect`
  only. The local policy still judges the full declaration.

### Why a turn stays on V1

The ClawAI output has the line `Chat kept on the older engine` with one reason: `old-server`, `research-mode`,
`context-mode`, `router-mode` or `chat-features` (a server without that field), `no-read-tools` (for example an untrusted workspace),
`prompt-empty` or `prompt-too-long`. `no-read-tools` now means a server without the empty catalog, or an edit command. The question itself is never logged. A turn that already started on V2 is never
sent again on V1: it may already have been billed.

### Who still calls V1

`tests/unit/legacy-engine-callers.test.ts` holds the list and fails on any new caller, and on a listed one that no
longer calls. V1 can be deleted when the list is empty.

| Caller                                                                      | Needs, to stop calling V1                                                             |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `agent-run-chat-retry.ts`, `prompt-execution-service.ts`, `chat-service.ts` | The default flip and the end of the switch                                            |
| `chat-participant-service.ts`                                               | The same: V2 is used when the switch is on                                            |
| `backend-advisor.ts`, `conversation-compaction.ts`, `streamed-answer.ts`    | The server release with `emptyReadOnlyCatalog`, then removal of the fallback          |
| `model-helper.ts`                                                           | The same                                                                              |
| `session-handoff.ts`                                                        | The server release with `emptyReadOnlyCatalog`, then removal of the fallback          |
| `backend-media-creation.ts`, `src/sdk/media-creation-http.ts`               | Server: a way to ask for a picture, video or audio file outside `POST /chat-messages` |
| `src/sdk/vision-port-http.ts`                                               | The option turned on, then removal of the fallback                                    |
| `backend-client.ts`                                                         | Goes with its last caller                                                             |

### The default flip (applied in 1.153.0, live round pending)

Proven with fakes: cases 1 to 5. The release waits for the server release and one live round of those cases. The flip:

1. `package.json`: `clawAI.chat.useRuntimeV2` `"default": true`.
2. `src/services/runtime-chat.ts`, `runtimeChatEnabled`: the fallback is `RUNTIME_ENGINE_ON_BY_DEFAULT` (also used by the SDK
   image call).
3. `tests/unit/runtime-chat.test.ts` ("is off by default") and `tests/unit/settings-core-readers.test.ts` expect `true`
   when nothing is set.
4. `package.nls*.json` `config.chat.useRuntimeV2`: only a very long request, an untrusted workspace and an older
   server still use the previous engine.
5. `docs/guide/settings.md`, `docs/wiki/features/runtime-v2-runs.md` and `settings-reference.md`: the new default.

The way back for one release is the same setting set to `false`.

## Removal inventory

Read 2026-12-24. "Goes" means only the old engine uses it. Nothing here is removed.

| Item                                                                                                                                                                                    | Goes or stays                        | Who still calls it                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `src/services/agent-run-service.ts`, `agent-run-chat-retry.ts`, `agent-run-guards.ts`                                                                                                   | Goes after cases 3, 4 and 7          | `agent-coordinator.ts`, `agent-execution-presenter.ts`; 7 test files                                       |
| `src/services/agent-run-service.types.ts`                                                                                                                                               | Split first                          | Also `bounded-command-runner.ts`, `vscode-workspace-edit-adapter.ts`, `tool-result-prompt.ts`              |
| `src/services/agent-workflow-service.ts`, `agent-execution-presenter.ts`                                                                                                                | Goes after cases 3, 4 and 7          | `agent-coordinator.ts`, `agent-coordinator-workflow-actions.ts`, `run-queued-agent.ts` types; 3 test files |
| The V1 branch in `run-queued-agent.ts` and `prompt-execution-service.ts`, `core/runtime/runtime-chat-route*.ts`                                                                         | Goes last                            | The panel send, the Ask and workflow commands                                                              |
| `services/chat-service.ts` (`send`)                                                                                                                                                     | Stays until the table above is empty | 11 source files, 6 test files; `createThread` is used by V2 too                                            |
| `core/context-envelope.ts`, `context-prompt.ts`                                                                                                                                         | Stays                                | V2 builds `workspaceContext` with it; the SDK uses it                                                      |
| `core/edit-plan.ts`, `SafeEditService`                                                                                                                                                  | Stays                                | Code actions, merge conflicts, spec files, debug mode                                                      |
| `core/sse-decoder.ts`                                                                                                                                                                   | Stays                                | V2 events and comparison                                                                                   |
| Setting `clawAI.chat.useRuntimeV2` and its 13 descriptions                                                                                                                              | Goes one release after the flip      | `runtime-chat.ts`, `package.json`                                                                          |
| Log line `Chat kept on the older engine`                                                                                                                                                | Goes with the setting                | `runtime-chat.ts`                                                                                          |
| `legacy.chat`, `legacy.edit-plan` in `vscode-runtime-target-adapter.ts`                                                                                                                 | Goes with V1                         | The capability manifest                                                                                    |
| `legacy-v1` mode in `runtime-negotiation.ts`                                                                                                                                            | Goes with the minimum version        | `runtime-protocol-service.ts`, `run-queued-agent.ts`, `runtime-chat.ts`                                    |
| The "update your server" message                                                                                                                                                        | Stays                                | It is what an old server's user sees                                                                       |
| Server `POST /chat-messages`                                                                                                                                                            | **Stays**                            | The web app sends every message with it, and every released extension up to now calls it                   |
| Server `GET /chat-messages/stream/:threadId`                                                                                                                                            | **Stays**                            | V2 streams on it too                                                                                       |
| Server `/chat-messages/parallel`                                                                                                                                                        | Stays unless decided otherwise       | Comparison in the extension and the web app                                                                |
| Documents: this list, `wiki/features/runtime-v2-runs.md`, `guide/settings.md`, `guide/extend-it.md`, `wiki/features/settings-reference.md`, `parity/SURFACE_INVENTORY.md`, `ROADMAP.md` | Updated at removal                   | Readers                                                                                                    |

### Decisions

- Case 7 (2026-12-24): a server older than 1.332.9 gets one sentence and the old engine, while the switch exists.
- Case 4 (2026-12-24, Ihab): move everything; the editable diff is built on the V2 approval.
- Open: does comparison (`/chat-messages/parallel`) count as V1?

## Order

1. Decide cases 7, 9, 10 and the comparison endpoint (decisions only).
2. Backend: run the research of a V2 run (case 3) and allow a run with no tools (cases 9, 10).
3. Parity tests on the V2 path for cases 4-6, written while V1 still exists, so both can be compared.
4. Move the panel send and the Ask commands to V2 behind a setting that is off by default; then turn it on.
5. Multi-run, or the recorded decision against it (case 8).
6. Remove V1 code, the `legacy.chat` and `legacy.edit-plan` capabilities
   (`src/infrastructure/vscode-runtime-target-adapter.ts`) and `legacy-v1` negotiation, last.

## Exit gate

V1 is removed only when every row above is closed with a test or a recorded owner decision, a full release has run with
the V2 route on by default, and rolling back is still one release away.

## Not verified

- A real V2 chat against a real server, its answer quality, speed and price compared with V1.
- Rows 4 to 6 with a real model or a real disk: the tests use fakes for both.
- How many installs talk to a server without protocol 2.0: _Unknown - ask the owner and record the answer._
