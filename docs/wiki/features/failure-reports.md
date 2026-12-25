# Failure reports (opt-in)

> When a run fails, the extension can tell ClawAI what kind of failure it was, in typed fields only. Off until you turn it on and agree to the list of what is sent.

## Why

- Business: failures on real machines are invisible today, so the same fault is met again and again. This is the client half of the self-healing program (plan sections 6 and 7, batch B5).
- Product: nobody has to write a bug report for a stall or a broken tool call, and nobody has to trust us blindly: the exact JSON can be read first.
- Technical: the incident service needs facts it can group (a code, a tool, a version, a count), not text it has to clean.

## Before and after

- Before: a failure reached ClawAI only if the user ran **Send Feedback** by hand.
- After: with consent, failures wait in a small queue on disk and are sent every five minutes in the background.

## What is sent, and what never is

- Sent: event type and outcome, failure code, built-in tool name, number of tries, time, extension version, operating system family, a random installation id, and how many runs and tool calls succeeded.
- Sent for a failure too: `class=<ErrorClass> step=<step>` from fixed lists, up to 8 lines `at <function> <line>:<column>` from this extension's own bundle, and a SHA-256 of those names; a report with frame lines is marked `DIAGNOSTICS_WITH_LOG_TAIL` ([change record](../../changes/2026-12-25-useful-failure-reports.md)).
- Never sent: code, prompts, answers, file names, paths, contents, error text, run or chat ids, model names, tokens, keys, frames of VS Code, Node, dependencies or other extensions. The local schema has no field for them, and its `message` and `log_tail` accept only the fixed shapes above.
- Captured: failed runs, stalled runs (no events, or the same call repeated), retries that ran out, and tool calls whose arguments do not fit the tool. A cancel, a refused permission and a used-up plan or credit are not failures and are not reported.

## How it works

- Commands: **Turn Failure Reports On or Off** (`clawAI.diagnosticReportsToggle`), **Preview Failure Reports** (`clawAI.diagnosticReportsPreview`), **View Sent Failure Reports** (`clawAI.diagnosticReportsSent`), **Delete Failure Reports** (`clawAI.diagnosticReportsDelete`: asks first, then clears the waiting queue and asks the server to delete what you sent). Setting: `clawAI.diagnosticReports` (default `false`, machine scope). Consent is stored next to it; both are needed.
- `src/core/diagnostic-report-tracker.ts` reads run events the panel already holds, plus endings decided in this window (`diagnostic-report-local-endings.ts`).
- `src/core/diagnostic-report-event.ts` builds each report from an allow-list, redacts it, and checks it against a strict schema. A value the redactor had to change drops the whole report.
- `src/core/diagnostic-report-context.ts` reads an error for its class and our own frames only. The message is cut off the stack first; when it cannot be, no frame is read.
- The consent version is 2. After an update that raises it, nothing is sent until **Turn Failure Reports On or Off** is run and agreed; no prompt appears by itself.
- `src/infrastructure/installation-key.ts` makes an Ed25519 key on this machine, one per account and backend, kept in SecretStorage. `src/backend/incident-client.ts` registers the public half and signs every batch over method, path, body hash, time, nonce, installation and key id.
- A success count is sent as one `SUCCESS` event whose `attempt_count` is the number, because contract v1 has no count field.

## How it fails

- Queue full (200 reports, `MAX_QUEUED_DIAGNOSTIC_EVENTS`) or disk error: the new report is dropped.
- Server down or busy: one log line, then a longer wait each time, up to one hour.
- Server missing, or it refuses: one log line, then silence until the window reloads. A refused key is deleted and replaced next time.
- Reports older than 14 days are deleted unsent (`DIAGNOSTIC_EVENT_MAX_AGE_MS`; the server refuses events older than 30 days).
- No run waits for any of this, and an error here never reaches a run.

## Security

- The setting alone is not consent, and a repository cannot turn it on: only the user value is read.
- Nothing is captured or sent under zero data retention, in an untrusted folder, or while VS Code telemetry is off. Zero retention also deletes what was waiting, and is checked again right before a send.
- A send makes one attempt and never refreshes the session, so a refused report cannot disturb a run. Redirects are refused.
- Turning reports off deletes the waiting reports and the key here, and revokes the key on the server. Reports already sent stay on the server until you delete them with **Delete Failure Reports**. How long the server keeps them if you never delete them is not set in this repository. _Unknown - ask the owner and record the answer._

## Not verified

- Not re-run for this page. No send against a real incident service, and no check of Ed25519 key creation inside the editor's own runtime.
- The incident service does not read `attempt_count` yet: it counts one success per event, so its success totals are too low until that changes.
- Failures inside sub-agents are not reported. Only the signed-in account's key is removed when reports are turned off.

## Where the code and tests are

- Code: `src/core/diagnostic-report-event.ts`, `src/core/diagnostic-report-tracker.ts`, `src/core/diagnostic-report-context.ts`, `src/services/diagnostic-report-service.ts`, `src/services/diagnostic-report-commands.ts`, `src/services/features/diagnostic-reports-feature.ts`, `src/infrastructure/installation-key.ts`, `src/backend/incident-client.ts`. Intervals and the backoff cap: `src/services/diagnostic-report-service.constants.ts`.
- Tests: `tests/unit/diagnostic-report-event.test.ts`, `diagnostic-report-context.test.ts`, `diagnostic-report-tracker.test.ts`, `diagnostic-report-service.test.ts`, `diagnostic-report-queue-file.test.ts`, `diagnostic-reports-feature.test.ts`, `incident-client.test.ts`, `installation-key.test.ts` (all in `tests/unit/`).
- Lists of all commands and settings: [commands reference](commands-reference.md), [settings reference](settings-reference.md).

## Review when

- A command or setting of this feature is added, renamed or changes its default, or a field is added to the report schema.
- `src/core/diagnostic-report-event.constants.ts` or `src/services/diagnostic-report-service.constants.ts` changes a limit.

Last verified: 2026-12-25 against version 1.159.0.
