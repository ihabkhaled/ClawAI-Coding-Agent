# 2026-12-28: a run must show what it is doing

Requested by the owner after watching the agent investigate the security watchdog (1.163.0).

Before: the timeline said "workspace.command · run" without the command, repeated reads looked
like a loop, a hung command looked like work, Stop did not end a run with a running tool, the
header showed a token estimate of the labels, and a spent step budget ended with no next step.

After: see the 1.164.0 changelog entry. The remaining gaps are in
[the dogfood list](../dogfood-2026-12-28-agent-visibility.md).

Tested: `npm run check`; in a real editor window the timed command, the quiet warning and Stop.
Not tested live: token counts from the new server events, and the spent-budget message.
