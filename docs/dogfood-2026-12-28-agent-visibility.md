# Dogfood 2026-12-28: what the owner and the lead could not see

Seen while the extension (1.163.0) ran the security watchdog investigation on Kimi k3.1 Pro, then glm-5.2.
Owner requirement: the run must show what it reads and runs, how far it is, and whether it is stuck, in the same
detail Claude Code shows. Fix state is under "Fixed so far".

| #   | Seen                                                                                                           | Wanted                                                         |
| --- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | Timeline lines say `workspace.command · run` with bytes and time, not the command                              | The command and its output, expandable                         |
| 2   | `Reading workspace` stays on screen with no file name, count or elapsed time                                   | Each file and range read, live, with a stuck warning           |
| 3   | The counter showed 203 tokens "estimated" while the ledger held 1.8M input tokens and about $3.8               | Real tokens and money spent, per run, live                     |
| 4   | The model list shows `Kimi k3.1 Pro · 0` although it costs about $1.7 per million tokens                       | The real price next to the model                               |
| 5   | 49 calls, 0 cached input tokens                                                                                | Prompt caching, or a note that this provider has none          |
| 6   | Agent commands have no user environment, so `ssh` exited 255 with empty output                                 | Say the environment was stripped, and why a command failed     |
| 7   | After two failed commands the run stopped and reported every item as not provable                              | Try another way, or ask                                        |
| 8   | Owner saw about 250 tokens in the panel and about 800,000 on the web for the same work                         | One count, the backend's, the same in both places              |
| 9   | No estimate of how long a step or the run will take                                                            | A rough time per step and for the run                          |
| 10  | A quiet model or a dropped event stream looks the same as normal work                                          | A live heartbeat, a stall warning, automatic continue          |
| 11  | Long file reads show no progress and no confirmation of what was actually read                                 | File, lines read and the next read                             |
| 12  | DeepSeek v4.1 Flash wrote a tool call as plain text; the run ended and showed the JSON as answer               | Recognise it, run it or ask again, never end the run           |
| 13  | A Medium run spent all 24 model turns reading, then died with "exceeded its model turn budget", no edit        | Warn before the budget runs out and offer a one-click continue |
| 14  | A test command showed "Running" for over 10 minutes with no output, elapsed time or timeout                    | Stream command output, show elapsed time, time the command out |
| 15  | The stop button in Runs did not stop that run, and the next message queued behind it; only a window reload did | Stop must always cancel the run and its process                |
| 16  | The agent wrote a test with a wrong expectation and never saw it fail because its command hung                 | Report an unfinished verification as not verified              |

## Fixed so far (rebuilt and installed locally, not yet released)

- Row 1: the timeline names the command (secrets masked) on requested, running and finished lines.
- Rows 2 and 11: a partial read names its line range; the newest step counts seconds.
- Row 10: after 45 s with no event the step says so. Automatic continue is still missing.
- Row 3 (part): the per-row "tokens" chips estimated the label text and are gone. Real per-turn
  usage is still not streamed: chat-service only sends totals with the final answer.

- Row 13: MEDIUM 40, HIGH 64, MAX 80, XHIGH 90 model turns (were 24/40/56/60); a spent budget now
  says what to do ("send continue"). A warning before the end is still missing.
- Row 14 (part): the step counts seconds. A forced command timeout is unchanged.
- Row 15: Stop now cancels the run at once, even while a tool is still running.

## Review when

- Any row is fixed, or a new gap is seen in a driven run.

1.165.0: the low-steps warning is fixed (said once, when a fifth of the model turns is left).

1.166.0: row 14, a command that blocks the run is stopped after ten minutes at most. Output streaming is still unchanged.

## Step budget endings (1.167.0, 2026-12-29)

The headless CLI already continued a spent run; the chat panel did not, so the owner saw "exceeded its model turn budget" and had to type "continue". `continueOnBudget` now does it for the panel. A task can therefore spend up to 11 times its effort budget before it stops.

A security review of the first version found two gaps, both closed before release: a request with its own limits (one file only, at most N reads) is never continued, because a new run would count its reads from zero; and nothing is continued after a refused or cancelled tool.

The panel only receives run endings from the local side, so a refusal that meets a spent budget is sent as `run.blocked` or `run.cancelled`, and a spent output budget never replaces a denied result.

## Stalled run that ignored Stop (1.168.0, 2026-12-29)

By reading the code: Stop only aborted a signal, and several awaits ignored it (journal save, run start, conversation lookup, attachment rollback, preparation), so the "Running" lane could not be cleared. Those awaits are now raced against the signal, a journal save is bounded to 30 s, a run admitted after Stop is cancelled, and the scheduler frees the lane 5 s after Stop whatever the work does. Abandoned work is not killed; it keeps its aborted signal. Which await hung in the reported run is still not proven.
