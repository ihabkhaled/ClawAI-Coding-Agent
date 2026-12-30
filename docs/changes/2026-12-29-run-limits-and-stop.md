# Runs carry on, stop, and time out

Releases 1.164.0 to 1.168.0, 2026-12-28 and 2026-12-29. Source: the
[2026-12-28 dogfood list](../dogfood-2026-12-28-agent-visibility.md). The first step is in
[run visibility](2026-12-28-run-visibility.md). Written down 2026-12-30.

## Why

- Product: a run died with "exceeded its model turn budget", or showed Running with no end.

## Behaviour

- The timeline says how many model turns are left once a fifth remains.
- A foreground command is stopped after ten minutes whatever it asks for (`src/core/command-timeout.constants.ts`).
- The panel starts the next run itself when the step allowance is spent, at most ten times
  (`PANEL_AUTO_CONTINUE_MAX`), each only after real work.
- Stop frees the panel after a five second grace, and saving the run journal times out after 30 seconds
  (`src/core/stop-grace.constants.ts`).

## Tests

`tests/unit/command-timeout.test.ts`, `runtime-budget-continuation.test.ts`, `stalled-run-stop.test.ts`. The results of
a gate run for this record: _Unknown - ask the owner and record the answer._
