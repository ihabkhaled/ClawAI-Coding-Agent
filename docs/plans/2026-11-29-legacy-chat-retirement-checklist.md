# Retiring the old chat engine (V1): check list

Owner decision, 2026-11-28 (Ihab): keep the old chat engine working now; remove it once Runtime V2 covers research and
every chat case. This is the check list that decision asked for. It was built by reading the code on 2026-11-29. Nothing
here is removed or changed yet.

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

- Whether the backend can already carry context or research on a V2 run today: this repository cannot show it.
- Whether V2 edit transactions already meet every guarantee in row 4. Nobody has compared them case by case.
- How many installs talk to a server without protocol 2.0: _Unknown - ask the owner and record the answer._
