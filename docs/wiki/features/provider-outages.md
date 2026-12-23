# Provider outages and runs that get nowhere

> A run waits out a short provider outage, leaves a provider alone when it keeps failing, and stops when it hangs or keeps failing for one reason. Same rules in the panel, the command line and the SDK.

## Why

- Business: a long run that dies on a short outage wastes the credit already spent on it.
- Product: the panel already waited and tried again; the command line and SDK ended at once. A script that runs overnight needs it most.
- Technical: the rules now live in `src/core/` (`provider-retry.constants.ts`, `provider-circuit*.ts`), so both surfaces share them.

## How to use

- Nothing to turn on and no setting: the rules apply to every run in the panel, the command line and the SDK.
- The numbers are constants, not settings: the waits are in `src/core/provider-retry.constants.ts`, the pause in
  `src/core/provider-circuit.constants.ts` (4 failures, 10 minutes, 3 minutes), the heartbeat limit in
  `src/core/runtime/runtime-stream-idle.constants.ts` (10 minutes, two windows) and the repeated-failure counts
  (advice at the 4th, 8th, stop at the 16th) in `src/core/runtime/runtime-no-progress.constants.ts`.
- Code: `src/core/provider-circuit.ts`, `src/services/runtime-studio-retry.ts`, `src/services/runtime-studio-fallback.ts`, `src/sdk/agent-run-fallback.ts`.
- Tests: `tests/unit/provider-circuit.test.ts`, `tests/unit/agent-run-provider-retry.test.ts`, `tests/unit/studio-provider-retry.test.ts`,
  `tests/unit/runtime-no-progress.test.ts`, `tests/unit/sdk-no-progress.test.ts`.

## Before and after

| Situation                              | Before (CLI and SDK)              | Now                                                                             |
| -------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------- |
| Provider down or empty answer          | The run failed                    | Next fallback model; with none left, the same model again after 15 s, then 60 s |
| Different calls failing for one reason | Went on until the budget was gone | Advice at the 4th and 8th failure, stopped as stuck at the 16th                 |
| Only heartbeats arrive                 | Waited until the deadline         | Reconnects after 10 minutes, fails after 20                                     |
| One provider fails again and again     | Every run tried it (panel too)    | Paused for 3 minutes after 4 failures within 10 minutes                         |

## How the pause works

- Counted per provider, in memory, for the whole process. A completed run clears the count.
- While paused, its models are skipped for a fallback on another provider. With no other provider, the request ends at once with a message that gives the time left.
- After the pause one try is allowed. If it fails, the provider is paused again.
- One run can cause at most 3 failures, so a single unlucky run never pauses a provider.
- With automatic routing the provider is not known, so nothing is paused.

## How it fails

- A wait stops at once on cancel, and is not started when the deadline has no room for it.
- The failure is held back while a retry may still help, and shown once when none is left.
- Only the two provider codes count, read from the `code` field. Text that quotes a code starts nothing.
- A restart of the editor or command forgets the counts.

## Security

- No new reach, setting or permission. A refused call is never counted as a failure, so the agent is not told to work around a refusal.

## Not verified

- Not run against a live outage. The tests use fake clocks and a scripted server.
- The numbers (4 failures, 10 minutes, 3 minutes) are chosen, not measured.
- A provider that serves many models is paused as a whole, even when only one of them is busy.
- Sub-agents of the panel have their own retry and do not use the pause. SDK sub-agents do.
- When a hung run is given up, the command line does not ask the server to cancel it.

## Review when

- A wait, a threshold or a provider code in the constants files named under How to use changes.
- Automatic routing starts to report which provider served a request (the pause then applies to it).

Last verified: 2026-12-24 against version 1.148.0.
