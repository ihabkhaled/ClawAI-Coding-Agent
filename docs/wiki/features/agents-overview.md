# Agents and Runs view

> One side bar list of everything the agent has open: chat requests, sub-agents, background processes and
> scheduled runs, with its state, its token usage when known, and what is waiting on you.

## How to use

- Open the "Agents and Runs" view (id `clawAI.agentsOverview`, collapsed by default) in the ClawAI side bar.
- Row actions: "Open Agent or Run" (`clawAI.openAgentsOverviewRow`), "Stop Agent or Run" (`clawAI.stopAgentsOverviewRow`) and "Show Approval Request" (`clawAI.approveAgentsOverviewRow`). They are row buttons, not palette commands; the full list is in [commands-reference](commands-reference.md).
- No setting belongs to this view.

## Why

- Business: backlog item 11 (Agents overview, [feature backlog](../../plans/2026-12-05-feature-backlog.md)). Work nobody can see or stop wastes a
  user's credit and trust.
- Product: a dev server, a sub-agent or a schedule could run with no single place that said so.
- Technical: the list and its rows existed since 2026-12-05 with no live source and no caller.

## Before and after

- Before: Needs You listed approvals and failures only; processes showed as terminals; schedules only in a picker.
- After: one view, one row per item, with Open, Stop and Review Approval. The badge counts items waiting on you.

## How it works

- `src/services/agents-overview-source.ts` reads the four owners directly and keeps no second copy. The sub-agent
  coordinator, `ProcessSupervisorService` and `ScheduledTaskService` gained `list` and `subscribe` where missing.
  Listeners hear only a change a row shows, not every streamed event.
- `src/core/agents-overview-chats.ts` turns the request queue and runs into rows. An approval or question is its own
  row, because the panel does not say which run asked. It is counted once.
- A run resumed after a restart is in no queue. One that first appears while no agent request is active gets its own row.
- `src/services/agents-overview-actions.ts` looks the row up again before acting. Open shows the chat, the process's
  terminal or the schedule's details. Stop on a schedule deletes it, after a confirmation.
- `ProcessSupervisorService.terminate` sent named signals, which `node-pty` refuses on Windows. It now closes the
  console there; without this, Stop could not work on Windows.

## How it fails

- A row that ended before the click: a message says nothing was done.
- A stop that fails: an error names the item and the reason; the row stays while the work is still running.
- A process whose terminal was closed: Open says it still runs; Stop still works.

## Security

- Review Approval only opens the chat view, where the full approval card is. No code path here answers an approval.
- Titles come from prompts, models and commands: they are redacted, cut to one line, and hidden characters are shown.
- The view adds no setting, no network call and no new power for the agent.

## Known gaps

- Only sub-agents report tokens, and only after an attempt ends. Other rows say "Cost unknown".
- Approvals queued behind the one on screen are not counted; the broker publishes only the current one.
- Open on a chat row focuses the side bar chat, not the editor tab that started the request.
- The activity bar icon adds the badges of Needs You and this view, so one approval can show as 2 there.
- Interrupting a process (SIGINT, the agent's own `interrupt` operation, `ProcessSupervisorService.interrupt`) still sends a named signal on Windows.

## Tests and code

- Code: `src/core/agents-overview.ts`, `src/views/agents-overview-view.ts`, `src/views/agents-overview-items.ts`, plus the three services above.
- Unit tests: `tests/unit/agents-overview.test.ts`, `agents-overview-source.test.ts`, `agents-overview-feature.test.ts`, `process-supervisor-service.test.ts`.

## Not verified

- The page was first written on 2026-12-23 without running anything. The unit tests above now exist; a real editor run of the view is not recorded.

## Review when

- A row kind (chat, sub-agent, process, schedule) is added, or a row action is renamed.
- `src/services/agents-overview-source.ts` changes which owners it reads.

Last verified: 2026-12-24 against version 1.148.0.
