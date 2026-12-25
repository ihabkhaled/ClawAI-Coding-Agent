# agent.team, sub-agents and orchestration

> The agent can hand parts of a big job to helper agents that run in parallel with less power than the lead, or you can run a plan file of agents in stages.

## Business why

- Large features split into independent parts; parallel agents save wall-clock time on big deliveries (`docs/ORCHESTRATION.md`: "Use it when the work splits into known parts").
- The cost is real: when the model decides on its own whether to delegate (`agent.team`), "small tasks got slower and cost about five times the tokens; a plan removes that guess" (`docs/ORCHESTRATION.md`). Tokens are money for ClawAI users, so the plan-file runner exists as the controlled path.
- _Unknown - ask the owner and record the answer._ (No document gives the commercial case for multi-agent delivery beyond the flagship goal in `docs/parity/HANDOVER.md`.)
- The orchestration doc states that a live comparison against a single-agent baseline was "NOT RUN when this was written (providers answered out of credit)".

## Product why

- Problem: one agent running everything is slow, and a free-running swarm is expensive and unsafe.
- Users: developers delivering a feature across modules; CI authors with a plan file.
- How it shows up:
  - Panel: sub-agent graphs (DAGs) from the run (F006), named presets in `<workspace>/.clawai/agents/agents.json` (F007), `inherit` of parent knowledge (F008), a shared note board (F009), messages between agents (`runtime.messages`), cross-window messages (F010), reviewer fan-out with `runtime.review` (F104), saved workflows (`runtime.workflows`, F011).
  - CLI/SDK: `agent.team` with `--allow-tools agents` and `--max-agents N` (1 to 8, default 4); `clawai orchestrate --plan plan.json [--dry-run]`.
- Acceptance criteria found: a child "can only have less than its parent: categories, write scope, budget and approvals are inherited and narrowed"; two children may not change overlapping files unless one uses `isolation: "worktree"`; before anything starts the orchestrator checks schema, duplicate names, cycles, write scopes, hosts, model pools, grants and file conflicts (`docs/TOOLS.md`, `docs/ORCHESTRATION.md`).

## How it works

- `agent.team` operations: `spawn`, `message`, `inbox`, `wait` (120 s by default, 240 s at most), `status`, `result`, `cancel`. Depth 2; 8 children per run; a task up to 8,000 characters, a self-contained brief. A child without its own budget gets 80 tool calls and 10 minutes when the parent has room (limits in `src/sdk/agent-team-tool.constants.ts`).
- Inheritance modes: `summary` or `findings` give the child the parent's goal, settled decisions, changed files and, for a reviewer, reports so far; `none` is the default (F008, 1.31.0). Definitions "only ever add instructions, never a runtime grant" (F007).
- Mailbox limits (panel graphs, `src/core/agent-mailbox.constants.ts`): 2,000 characters, 50 unread per recipient, 40 sent per sender, 300 held in all. The `agent.team` bus (CLI and SDK, `src/sdk/agent-team-tool.constants.ts`) is tighter: 20 waiting per agent and 60 sent per agent in a run. The board is per graph (`src/core/agent-board.ts`).
- Cross-window mailbox (ADR 0005): files under `<globalStorage>/mailbox`, heartbeat every 10 s (stale after 30 s, 20 peers), atomic write with rename retried 4 times at 15 ms, message 2,000 characters, inbox 50 messages and 128 KiB, 40 sends per window, unread dropped after 10 minutes. Refused under zero retention or in an untrusted workspace. Same user and machine only.
- Orchestrate plan (`schemas/clawai-orchestrate-plan.schema.json`): stages as a DAG; `maxParallel` 1 to 8 (default 2); `onFailure` `stop`, `continue` or `retry:1` to `retry:3`; agents with `tools`, `writeScope`, required `budget {maxToolCalls, maxDurationSec}`, `doneChecks` run again by the orchestrator, `isolation` `none` or `worktree`; model pools; every stage ends in a gate the orchestrator, not a model, runs. Reports `report.json` and `report.md` under `<state>/orchestrate/<run>/`.
- Exit codes (the shared headless contract in `src/core/headless-outcome.ts`, see [HEADLESS](../../HEADLESS.md)): 0 passed, 1 failed, 2 plan refused, 3 not signed in, 4 blocked by a policy, 5 timeout or budget used up, 6 password change required, 130 cancelled.
- Settings: none are specific to this feature; the CLI flags are `--allow-tools agents` and `--max-agents` (see [HEADLESS](../../HEADLESS.md)).
- Key files: `src/infrastructure/sub-agent-tool-executor.ts`, `src/services/sub-agent-coordinator-service.ts`, `src/services/runtime-sub-agent-executor.ts`, `src/core/multi-agent-dag.ts`, `src/services/file-lease-manager.ts`, `src/services/sub-agent-worktree-service.ts`, `src/sdk/agent-team*.ts`, `src/sdk/orchestrate*.ts`, `src/headless/orchestrate-cli.ts`.
- Security: a sub-agent "cannot spend its parent's budget twice or reach outside its folders" (1.99.0); sub-agent diagnostics are redacted before writing to disk (2026-08-16); a sub-agent worktree is released on in-band failure too (2026-08-15).

- Editor sub-agents: a child runs on the parent's picked model (1.154.0) or router mode (1.155.0), never one the parent
  model names. Its final answer returns to the parent, marked when partial or shortened; outside text it read marks the
  parent. Code: `src/services/sub-agent-handover.ts`.

## Decisions

- Children get strictly less than parents (narrowing, not extending).
- Disjoint write scopes or a worktree per child, to avoid two agents editing the same file.
- Plan file over free delegation for known work, after the "five times the tokens" finding.
- Cross-window mail is a per-user file mailbox: no network listener, no daemon, no backend contract, works offline (ADR 0005). Alternative rejected: a network or backend route. Cost: at-most-once delivery with a 10 minute TTL; anyone who can write the user's global storage can forge mail, so content is treated as a steering suggestion.
- Fork tasks stop advertising `mandatoryGateIds` (2026-09-09).
- Definitions never grant tools, model or budget (F007).

## History

- 2026-08-02: bounded sub-agent DAGs; isolated agent commits; bounded flagship deliveries (0.40.0).
- 2026-08-15: fix parallel sub-agents and harden turn budgets; surface the real reason a nested run failed.
- 2026-08-16: sub-agent status and outcome logged; diagnostics redacted.
- 2026-09-08: reviewers report structured findings (0.73.0).
- 2026-09-09: named, persisted sub-agent definitions (0.83.0).
- 2026-09-10: inherit (1.31.0); shared note board (1.32.0).
- 2026-09-29: agent mailbox and teams (1.81.0).
- 2026-09-30: cross-window mailbox, ADR 0005 (1.84.0).
- 2026-10-02: `agent.team` in the CLI and SDK (1.96.0); orchestrate runner and security hardening (1.99.0).

## Change 2026-12-05: file-defined sub-agents (editor only)

`<workspace>/.clawai/agents/<name>.md` ([format](../../CLAWAI_FOLDER_SPEC.md)). Business and product why: a team keeps a narrow
reviewer or tester in its repository. Technical why: a repository file is untrusted, so it may only remove tools or
confirm a model the task already allows; a broken file blocks the task instead of running it unrestricted. Before: only
`agents.json` prompt presets. Rejected: YAML headers, and letting a file pin a model on AUTO. Gaps: ignored tools and
model are not shown in diagnostics; the model is not told which files exist; link refusal not checked on a real file
system; no CLI or SDK. Tests: `file-agent`, `vscode-file-agent-source`, `sub-agent-file-agent`. Requested by the owner (coding agent wave, 2026-12-05). Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Change 2026-12-23: agent files in the CLI and SDK

`agent.team spawn {agent: "<name>"}` applies `<workspace>/.clawai/agents/<name>.md`. Why: the same reviewer file works in the editor
and in CI. Before: editor only. The file is untrusted, so the child gets only tools that the file and the parent both
have; the network, shell, `ssh` and `contract` categories must still be named by the spawn; a `model` is reported and
never used; a broken or missing file refuses the spawn. The names of valid files are shown to the model, their
descriptions are not. A grandchild keeps the narrowing. Code: `src/sdk/agent-team-file.ts`, `agent-file-source.ts`.
Test: `tests/unit/agent-team-file.test.ts`. Not verified: the author ran no check; no live model.

## Tests and evidence

- `tests/unit/agent-team-*.test.ts` (bus, cli, control, factory, glob, modes, narrow, run, worktree), `adv-team-budget`, `adv-team-merge`, `adv-team-spawn`: team limits, narrowing, merges, spawn.
- `tests/unit/orchestrate-*.test.ts` (cli, engine, run, schema-file, validate): plan validation, run, report; a test fails when the JSON schema and the Zod schema differ.
- `tests/unit/multi-agent-dag`, `sub-agent-*` (coordinator, definitions, findings observer, inheritance, recovery, worktree), `agent-board`, `agent-mailbox`, `cross-window-mailbox*`, `runtime-studio-sub-agents-plugins`.
- Live proof: `docs/ORCHESTRATION.md` says the live comparison against a single-agent baseline was NOT RUN. Cross-window mail across machines is out of scope (ADR 0005).

## Change 2026-12-25: a resumed run keeps its route (1.156.0)

The recovery capsule stores the router mode beside provider and model; a resume restores them before the run is
registered (`resumedRoute` in `src/services/sub-agent-handover.ts`). A journal without the mode is unknown: a child
starts only when the composer shows local models only. See
[the change record](../../changes/2026-12-25-resumed-run-route.md).

Since 1.157.0 the resume writes the route onto the registered request even when project notes hand the run a copy, and
a `runtime.journal` save keeps the stored capsule ([record](../../changes/2026-12-25-resume-records-host-owned.md)).
Since 1.158.0 a save on a resumable run takes only notes ([record](../../changes/2026-12-25-journal-host-owned.md)).

## Known gaps and risks

- Tokens are not reported per run in orchestrate reports ("the SDK does not surface per-run token usage").
- A worktree starts from HEAD, so it does not see an earlier stage's uncommitted files.
- `maxParallel` above a model's rate limit shows up as 429s.
- Sub-agents cannot be addressed across windows.
- A model-made `spawn` cannot name http, browser or shell options.

## Open questions

- GAP: When will the baseline comparison be run, and what result counts as success?
- GAP: Why is the default `maxAgents` 4 and the ceiling 8?
- GAP: Are team costs shown to the user before a spawn?
- GAP: Who owns cross-window mail forgery risk acceptance?

## Review when

- A limit in `src/sdk/agent-team-tool.constants.ts`, `src/core/cross-window-mailbox.constants.ts` or the plan schema (`schemas/clawai-orchestrate-plan.schema.json`) changes.
- The live baseline comparison in [ORCHESTRATION](../../ORCHESTRATION.md) is run, or a new `agent.team` operation is added.

Last verified: 2026-12-25 against version 1.155.0 (the router mode, identity and review route sections).

## Change 2026-12-25: router modes, task identity and the review's route (1.155.0)

- Why: a user who chose local models only or privacy first expects helpers to obey it. Before, a helper's run start named
  no mode, so the server routed it as AUTO; the composer's agent runs did the same. 1.154.0 claimed otherwise.
- After: the start carries the mode (`startCarriersFor` in `src/services/sub-agent-handover.ts`, and
  `src/services/run-queued-agent.ts`). A server without `startFields.routingMode` gets no child (plain message); a
  composer agent run takes the older engine there. A running request's own mode wins over the composer's.
- Task identity: the model writes `runtime.agents` graphs and cannot know the identity numbers, so
  `src/infrastructure/sub-agent-tool-executor.ts` stamps each task with those of the invocation. The coordinator still
  blocks a task whose numbers differ from the current ones when it starts.
- Review My Changes passes the route it showed as a separate argument of the coordinator run. A graph has no field for
  it, so a model cannot set it.
- Rejected: starting the child as AUTO on an older server; reading the reviewers' route from the graph's model policy,
  which a model writes.
- Requested by the owner (release 1.155.0). Tests: `sub-agent-handover`, `sub-agent-epoch-stamp`,
  `run-queued-agent-attachments`, `review-my-changes-service`. Not verified: a live server or model, a real editor window.
