# 2026-12-30: pick the judge in Compare + Judge

Asked by: the owner (harness backlog of 2026-12-30). Version: unreleased.

## Before

The first selected model judged. There was no way to choose. The extension sent that model's catalog key as the
judge. An installed Ollama model is keyed `OLLAMA:<name>` but runs as `local-ollama`, so the server asked the Ollama
cloud connector for a model it does not serve, and the card said the judge could not rank the answers.

## After

- A judge list in the Compare + Judge tray, using the panel's searchable picker, and a second quick pick in
  **Judge Responses**. The default, "First selected model", keeps the old choice.
- The judge is sent as `provider:model` of the model that runs.
- The card says whether the judge did not answer or its reply could not be read.

## Why judging is skipped or missing

| What the card says                 | Cause                                                                                                                                        |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Too few answers to judge           | Fewer than two models completed, or the whole run failed                                                                                     |
| The judge model did not answer     | The judge call failed: provider error, credit, a cloud judge in a local-only conversation, or the key bug above                              |
| The judge reply could not be read  | The reply was not the expected JSON. The judge's output is capped at 1,500 tokens; a model that thinks at length may spend it (not measured) |
| The judge verdict was not returned | The stored messages could not be read after the run                                                                                          |

No judge runs at all when the server answers a Compare request by creating a file.

## Alternatives

- A typed model name: refused by the parent project's rule 71 (a model is picked, never typed).
- Remembering the last judge in a setting: not asked for; the pick lasts while the panel is open.

## Tests

`compare-judge-choice.test.ts`, `pickers-script.test.ts`, `chat-inbound-message.test.ts`,
`prompt-execution-service.test.ts`, `compare-verdict.test.ts`. No live run and no screenshot.
