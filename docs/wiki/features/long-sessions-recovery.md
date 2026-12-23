# Compaction, long sessions, retries and repetition detection

> Long conversations are summarized before they fill the model window, and runs survive backend restarts, rate limits, busy providers, hung streams and a model stuck repeating itself.

## Business why

- A long agent run that dies on a deploy, a rate limit or a loop wastes the user's time and the platform's credit. The changelog frames the fixes as "Rate limits no longer stall or sink a run" (1.100.0) and "Runs in the panel are harder to break" (1.102.0).
- Rows F040 (context window indicator) and F041 (automatic compaction) of the parity program ([audit F032-F055](../../parity/AUDIT_F032_F055.md)).
- Plan and credit limits now stop at once with a plain message instead of four retries (1.110.0); spent credit still hands over to the next fallback model (1.101.0, 1.110.0).
- Revenue value of reliability: _Unknown - ask the owner and record the answer._

## Product why

- Problem: a long chat hits the model window; a model repeats the same call; a stream goes silent; the backend restarts mid-run; a model is rate limited or out of credit.
- Who: everyone using the panel or the CLI for long work.
- How it shows up:
  - The composer warns at 85% of the prompt allowance and again when the draft will not fit; silent under automatic routing or an unknown window.
  - Setting `clawAI.autoCompact` (resource scope): `off`, `prompt` (default, an inline "Context nearly full" card with Summarize and continue or Not now), `automatic`. At most 3 automatic compactions run in a row, then a person is asked (`MAX_AUTOMATIC_COMPACTIONS_IN_A_ROW`). **Compact Conversation** (`clawAI.compactConversation`) works on demand and continues in a new thread; the original stays in history.
  - Setting `clawAI.fallbackModels` (default empty; CLI `--fallback-model`, env `CLAW_FALLBACK_MODELS`): the next model takes over on a stubborn 429, spent credit, or a busy provider. The panel says "Switched model" and why.
  - Panel only (1.127.0): when no other model is left and the provider is briefly unavailable, the panel says "Trying again", waits 15 s then 60 s, and continues the task. A stuck local read is stopped after 1 minute and the run goes on (`RUNTIME_READ_TIME_LIMIT_MS` in `src/core/runtime/runtime-tool-time-limit.constants.ts`; the 1.127.0 changelog said 5 minutes, the code now says 1).
  - A repeated call is refused on the 3rd identical try and stops the run on the 8th. A stream with no real event for 10 minutes re-attaches once, then the run ends with "The run stopped responding".
  - Events that only say "still thinking" (`reasoning.*`, `status.*`, `narration.*`, `run.phase`) renew that window for at most 30 minutes after the last real event (2026-12-23). A run that only thinks therefore ends within about 50 minutes.
  - If VS Code closes in the middle of a tool call, the next start shows a warning, asks the server to stop that run and never repeats the call (2026-12-23).
  - A run in flight survives a backend restart; active runs recover after a restart (2026-08-26 commit).
- Acceptance found in the docs: an unknown window never triggers compaction; only a successful change to the workspace resets the repeat count; polling tools (process watch, agent team, browser) are never counted.

## How it works

Context and compaction:

- `src/core/context-budget.ts`: a quarter of the window is reserved for the answer, bounded to 1,024 to 32,000 tokens.
- `src/core/context-compaction.ts`: compaction is offered at 90% of the prompt allowance; the instruction asks to keep goal, decisions and why, work done, open work, open questions and files, and to omit narration.
- `src/core/compaction-trigger*.ts`, `src/core/compaction-trigger-offers.ts`, `src/services/compact-conversation-command.ts`. Offers are remembered per conversation (256 kept, 16 pending) so a nearly-full chat is offered once, not on every render. The automatic mode reuses the manual command and skips its question.
- A run in flight is never compacted, because that would split the record across two threads (audit F041).

Retries and recovery:

- Backend client (`src/backend/backend-retry*.ts`): reads 3 attempts in 20 s; commands 8 in 120 s; run start 4 in 60 s. Run start repeats only when the server cannot have admitted it (a 429), so a lost reply never starts a second run.
- Stream: `src/core/runtime/runtime-stream-idle*.ts`, `src/services/runtime-event-stream-service.ts`; reconnect from the last sequence number.
- Restart in the middle of a tool call (`src/services/vscode-runtime-recovery*.ts`): an interrupted call is one the journal has as `prepared` or `executing`. Order: warn the user, cancel the server run (waits up to 10 s), release the binding, mark the journal `abandoned`. A failed cancel or release is logged and recovery goes on. With another account signed in, the run is not cancelled. A journal without a binding in this workspace is left alone, because another window may be running it. A run blocked by any other change (files, branch, policy) is also cancelled and released, without the warning.
- Plan and credit codes are `RuntimeLimitReachedError` and are not retried; a true model 429 gets 4 tries then fallback (`src/headless/retry-policy*.ts`, `src/core/retry-classifier.ts`, `src/sdk/model-fallback.ts`).
- Empty provider answers are retried once (2026-08-20 commit).
- Repetition: `src/sdk/repetition-guard*.ts` (CLI and SDK), the shared numbers in `src/core/repetition-guard.constants.ts` (refused at 3, told to stop reading at 5, run ends at 8) and the panel guard; a call is a repeat when the same tool, operation and arguments were made in the last 40 calls and nothing changed. A read-only streak of 40 calls adds a "reading too long" note in the SDK, then again every 10 reads; the panel does not have that nudge yet (1.102.0 known gap).
- Recovery: `src/services/runtime-startup-recovery.ts`, `runtime-recovery-policy.ts`, `runtime-recovery-launcher.ts`, `vscode-runtime-recovery.ts` (tests below) and the durable run journal (`src/core/durable-run-journal.ts`).

## Decisions

- Measure and act are separate: the panel reports the total it alone knows; the host derives the capacity it alone owns (audit F041).
- Default `prompt`, not `automatic`: summarizing discards detail, so it asks first. Offered once per conversation (audit F041).
- A plan limit does not trigger model fallback because another model would hit the same limit; spent credit still does (1.110.0).
- Retry the same model only for the two transient provider codes, at most twice, with no new setting (1.127.0). Why: the owner asked the agent to retry rather than stop (2026-11-28), and the server already tried within seconds. Rejected: retrying unknown errors (they can repeat forever or hide a bug). Retrying in the CLI and SDK was rejected then and added on 2026-12-23: see [Provider outages](provider-outages.md).
- Only reads of local tools (`knowledge.context`, `workspace.files`, `workspace.intelligence`, `workspace.scan`) get a per-call time limit (1.127.0). Rejected: limiting changes or commands, because an abandoned one could still act later.
- The repeat threshold is 3 and 8: the 3rd call is refused to teach the model; the 8th ends the run ([HEADLESS](../../HEADLESS.md), "Loop guards"). The reason for these exact numbers: _Unknown - ask the owner and record the answer._
- Stream idle of 10 minutes, one re-attach. A running tool call keeps the window open.

## History

- 2026-08-15: a run survives a backend restart and offers only executable tools; sub-agent fixes.
- 2026-08-20: empty provider responses retried once.
- 2026-08-26: active runs recover after a restart.
- 2026-09-10: context warning and room for the answer (1.11.0), manual compaction (1.12.0), automatic compaction setting (1.25.0).
- 2026-10-03: model fallback on repeated rate limit (1.100.0).
- 2026-10-31: fallback when credit is spent (1.101.0).
- 2026-11-01: loops, hung streams and flaky calls stop cleanly; compaction offer becomes an inline card (1.102.0); fallback also when the provider is busy or down, with a request id per fallback start (1.103.0).
- 2026-11-02: a plan or credit limit stops at once with a clear message (1.110.0); GET requests retry by default to 3 attempts in 20 s and stream-idle recovery tests were added (1.111.0).
- 2026-11-28 (1.121.0): a blocked run no longer waits out the idle windows; the follow loop ends on `run.blocked` like the other end events (`tests/unit/runtime-event-stream-terminal.test.ts`). The repeat window is 40 calls (comment corrected).
- 2026-11-29 (1.127.0): before, a provider outage that outlasted the server's quick retries ended the run, a hung read could hold it until the run deadline, and the panel called every switch "rate limited". Now it waits and continues, a read stops at the read time limit (5 minutes then, 1 minute now), and the panel names the real reason. Requested by the owner ("retry rather than stop").

- 2026-12-23: before, a restart during a read waited about 20 minutes and then said "The run stopped responding"; during a write it left the server run alive and told the user nothing. Now the user is told at once and the run is ended. Status events could also hold a hung run open without limit; now 30 minutes. Not chosen: sending the server a "result unknown" so the run can continue, because nobody has checked that the server resumes after such a late result.

## Tests and evidence

- Compaction (in `tests/unit/`): `context-budget.test.ts`, `context-compaction.test.ts`, `auto-compaction.test.ts`, `compact-conversation-command.test.ts`, `compaction-offer.test.ts`, `compaction-offer-message.test.ts`, `chat-view-provider-compaction.test.ts`; Playwright `tests/playwright/compaction-offer.e2e.ts`.
- Retries: `retry-backend.test.ts`, `retry-backend-client.test.ts`, `retry-policy.test.ts`, `model-fallback.test.ts` (all in `tests/unit/`), `tests/integration/runtime-resilience.test.ts`, `tests/integration/panel-resilience.e2e.test.ts`, `tests/integration/headless-credit-fallback.e2e.test.ts`; Playwright `tests/playwright/retry.e2e.ts`, `tests/playwright/model-fallback-notice.e2e.ts`.
- Repetition and stream (in `tests/unit/`): `repetition-guard.test.ts`, `repetition-run.test.ts`, `panel-repetition-guard.test.ts`, `panel-repetition-polling.test.ts`, `runtime-stream-idle.test.ts`, `runtime-stream-idle-service.test.ts`, `runtime-stream-resume.test.ts`, `runtime-studio-idle-failure.test.ts`.
- Recovery (in `tests/unit/`): `runtime-startup-recovery.test.ts`, `runtime-recovery-policy.test.ts`, `vscode-runtime-recovery.test.ts`, `sub-agent-recovery.test.ts`.
- 1.127.0 (in `tests/unit/`): `studio-provider-retry.test.ts`, `runtime-tool-time-limit.test.ts` (fixtures and fake timers; not run live).
- Live: the fallback fix in 1.103.0 was found by running the CLI live against a busy Gemini model. Credit fallback on the panel path and cache-write display are described as tested with fixtures. Older-backend behavior is unverified.

## Known gaps and risks

- The warning does not name the tool: the journal keeps ids only. A run cut short during a tool call is ended, not continued.
- The 2026-12-23 changes have unit tests only; no real editor restart and no live server were tried.
- The "run was stopped" repeat message is English only (1.102.0); the stopped-responding message is translated in 12 locales since 1.111.0.
- The SDK "reading too long" nudge is not in the panel.
- GET retries are opt-in per call (1.102.0), default since 1.111.0.
- Legacy Runtime V2 journals without a recovery capsule fail closed instead of resuming ([KNOWN_LIMITATIONS](../../labs/KNOWN_LIMITATIONS.md)).
- Compaction needs a known model window; with automatic routing it stays quiet.

## Open questions

- _Unknown - ask the owner and record the answer._ Should compaction default to `automatic`?
- _Unknown - ask the owner and record the answer._ Who sets the default fallback models for a plan?
- _Unknown - ask the owner and record the answer._ Are the idle (10 min) and repeat (3 and 8) thresholds tuned from field data?

## Review when

- A setting or command of this feature (`clawAI.autoCompact`, `clawAI.fallbackModels`, Compact Conversation) is added, renamed or changes its default.
- A number in `src/core/repetition-guard.constants.ts`, `src/core/runtime/runtime-stream-idle.constants.ts`, `src/core/runtime/runtime-tool-time-limit.constants.ts` or `src/backend/backend-retry.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
