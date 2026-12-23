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

## Where each case stands (2026-12-23)

New in this step: the user setting `clawAI.chat.useRuntimeV2` (off by default), the "update your server" message, and
tests that run both engines over one fake workspace (`tests/unit/legacy-retirement-parity.test.ts`). No case is fully
closed. "Client done" means the extension's half is written; the tests were written but not yet run when this was
recorded.

| #   | State                         | What is there now                                                                                                                                                                 | What is still missing                                                                                                                                                                                                                                                       |
| --- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Partly                        | With the setting on, a chat with context "none", no research, `AUTO` or one chosen model, and a request of at most 10,240 bytes goes to V2 as a read-only run. Attachments go too | A context carrier and a research carrier (backend)                                                                                                                                                                                                                          |
| 2   | Waits for the backend         | The Ask commands go through the same switch, but each one attaches context, so **all three still use V1**                                                                         | The context carrier                                                                                                                                                                                                                                                         |
| 3   | Waits for a decision          | Falls back to V1, logged as `research-mode`                                                                                                                                       | `researchMode` and `researchProviderId` on the run start, or the decision to use the `workspace.web` tool                                                                                                                                                                   |
| 4   | Partly                        | Tested on both engines: same files result, unsafe paths refused, one repair, a changed file refused, a failed write rolled back                                                   | V2 writes one file per tool call, so **several files are not one atomic change**. V2 shows an approval card, not V1's diff that can be corrected. Whole-file replacement is only guarded in V2's one-file scope. V2 has a budget instead of the two-round diagnostics limit |
| 5   | Client done, waits for case 1 | A run can be limited to reading. The read-only commands use the switch, but each one attaches context, so **all still use V1**                                                    | The context carrier                                                                                                                                                                                                                                                         |
| 6   | Client done                   | Tested: Plan mode writes nothing on V1 or V2, and V2 does not ask                                                                                                                 | A live comparison of the plan text                                                                                                                                                                                                                                          |
| 7   | Shown, not enforced           | An old server gets one clear message, in 13 languages. An unreachable or failing server does not                                                                                  | The minimum version and the date it is enforced                                                                                                                                                                                                                             |
| 8   | Open                          | V2 chat waits behind any other V2 run in the same window                                                                                                                          | The server allows 8 (`maxActiveRuns`); the limit is the client's single active run                                                                                                                                                                                          |
| 9   | Decision                      | Unchanged                                                                                                                                                                         | See decisions                                                                                                                                                                                                                                                               |
| 10  | Decision                      | Unchanged                                                                                                                                                                         | See decisions                                                                                                                                                                                                                                                               |

### Why a turn stays on V1

The ClawAI output has the line `Chat kept on the older engine` with one reason: `old-server`, `research-mode`,
`context-mode`, `router-mode`, `no-read-tools` (for example an untrusted workspace), `prompt-empty` or
`prompt-too-long`. The question itself is never logged. A turn that already started on V2 is never sent again on V1: it
may already have been billed.

### What the backend has to add

Read on 2026-12-23 in chat-service (`runtimeStartSchema`, compared with `CreateMessageDto`). The run start accepts
`schemaVersion`, `threadId`, `clientRequestId`, `idempotencyKey`, `prompt`, `fileIds`, `manifestHash`, `toolCatalogHash`,
`toolDefinitions`, `provider`, `model`, `epochs` and `budget`, and refuses any other field.

| Need                            | Field                                                                                                                                                               | Cases   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Workspace context               | A new context field, or a larger `prompt` (now 32,768 bytes). V1 has no context field either: the extension puts the files inside `content`, which allows much more | 1, 2, 5 |
| Web research                    | `researchMode`, `researchProviderId`                                                                                                                                | 3       |
| The other router modes          | `routingMode` (now only "automatic" or "this model" can be expressed)                                                                                               | 1       |
| Usage by feature                | `clientIntent`                                                                                                                                                      | 1, 2, 5 |
| A server-side read-only promise | A new read-only flag. Today only the extension enforces it, by the tool list it sends and by refusing other calls                                                   | 5       |

### Decisions for the owner

1. Case 7: which server version is the minimum, and from what date is it enforced?
2. Cases 1, 2, 5: a new context field, or a larger `prompt`?
3. Case 3: carry the research mode, or let the `workspace.web` tool replace it?
4. Case 4: accept one file per change and approval cards, or build changes over several files and an editable diff in V2 first?
5. Case 8: accept one run at a time per window, or build several?
6. Cases 9 and 10: keep the plain message endpoint for helper calls and SDK image reading?
7. Does comparison (`/chat-messages/parallel`) count as V1?

## Order

1. Decide cases 7, 9, 10 and the comparison endpoint (decisions only).
2. Backend: context and research carriers on the V2 run start (cases 1-3).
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
