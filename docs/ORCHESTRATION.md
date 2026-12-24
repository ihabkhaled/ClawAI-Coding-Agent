# Orchestration: delivering a flagship from a plan file

`clawai orchestrate --plan plan.json` runs a plan you wrote: stages as a DAG, each agent a narrowed run with its own files, budget and checks, each stage closed by a gate that the orchestrator (not a model) runs. Use it when the work splits into known parts. When the model decides on its own whether to delegate (`agent.team`), small tasks got slower and cost about five times the tokens; a plan removes that guess. The plan runs on the same spawn code as `agent.team`, so a child can only hold less than the run grants.

SDK: `orchestrate(plan, { config: { auth, model, ... }, ceiling, onEvent, signal })`, exported from `src/sdk`. The plan schema is `schemas/clawai-orchestrate-plan.schema.json` (generated from the zod schema in `src/sdk/orchestrate-plan.schema.ts`, with the limits in `src/sdk/orchestrate-plan.constants.ts`; `tests/unit/orchestrate-schema-file.test.ts` fails when the file and the zod schema differ).

Code: command line `src/headless/orchestrate-cli.ts` and `src/headless/orchestrate-args.ts`; validation `src/sdk/orchestrate-validate.ts`; the run `src/sdk/orchestrate-engine.ts` and `src/sdk/orchestrate-runner.ts`; reports `src/sdk/orchestrate-report-build.ts` and `src/sdk/orchestrate-report-write.ts`. Tests: `tests/unit/orchestrate-validate.test.ts`, `tests/unit/orchestrate-engine.test.ts`, `tests/unit/orchestrate-run.test.ts`, `tests/unit/orchestrate-cli.test.ts`. The flags of the command are in [HEADLESS.md](HEADLESS.md#subcommands-and-their-flags).

## Plan

```json
{
  "name": "tiny-lib",
  "goal": "...",
  "workspace": ".",
  "maxParallel": 2,
  "onFailure": "stop",
  "timeoutSec": 600,
  "modelPools": { "cheap": ["glm-5.2", "kimi-k2.6"] },
  "stages": [{ "id": "modules", "dependsOn": [], "agents": [], "gate": { "doneChecks": [] } }]
}
```

| Field         | Meaning                                                                                                                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | Starts with a letter, then a-z, 0-9, `-`; up to 24 characters. Names the run in reports.                                                                                                                                                                                                                            |
| `goal`        | One or two sentences (at most 2,000 characters), given to every agent as context.                                                                                                                                                                                                                                   |
| `workspace`   | Folder every agent works in (relative to where you run the command). Default `.`.                                                                                                                                                                                                                                   |
| `maxParallel` | Agents running at once across all stages, 1 to 8 (default 2).                                                                                                                                                                                                                                                       |
| `onFailure`   | `stop` (default): the first failed stage cancels everything running and skips the rest. `continue`: only the failed stage's dependents are skipped. `retry:N` (1 to 3): a failed agent gets N more attempts (the next model of its pool); when they are spent it behaves as `stop`. A failed gate is never retried. |
| `timeoutSec`  | Whole-run limit (10 to 86,400). Reaching it cancels everything; the run ends `timeout`.                                                                                                                                                                                                                             |
| `modelPools`  | `{ "cheap": ["m1", "m2"] }`: at most 8 pools of 1 to 8 model ids each (a pool lists models, not other pools). An agent with `"model": "pool:cheap"` takes the next model round the pool; a retry moves one further.                                                                                                 |
| `stages[]`    | At most 20 stages. `id` (starts with a letter, a-z, 0-9, `-`, up to 32), `dependsOn` (stage ids), `agents` (1 to 32 per stage), optional `gate`: `{ "doneChecks": [...] }` with 1 to 10 checks.                                                                                                                     |

An agent:

| Field        | Meaning                                                                                                                                                                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`       | Unique in the whole plan (starts with a letter, then a-z, 0-9, `-`; up to 24). `lead`, `all`, `self`, `parent` are reserved.                                                                                                                        |
| `task`       | A self-contained brief (at most 7,000 characters): exact paths, interfaces, how to verify, what to report. The child cannot see anything else.                                                                                                      |
| `model`      | A model id or `pool:<name>`. Default: the run's model.                                                                                                                                                                                              |
| `tools`      | At least one of `read, write, command, git, git-write, http, http-write, browser`. At most what the run grants. `mcp`, `agents`, `ssh` and `contract` cannot be named.                                                                              |
| `writeScope` | Up to 16 workspace-relative globs the agent may change. Empty means anywhere.                                                                                                                                                                       |
| `budget`     | `{ maxToolCalls (1-2000), maxDurationSec (10-7200) }`, required.                                                                                                                                                                                    |
| `doneChecks` | Up to 10 of `[{label, command, cwd?, timeoutSec?}]` (`label` up to 80 characters, `timeoutSec` 1 to 3,600, default 600): the agent is sent back to work until they pass, and the orchestrator runs them again after it ends, in the real workspace. |
| `isolation`  | `none` (default) or `worktree`: own git checkout from HEAD, merged back on completion, always removed.                                                                                                                                              |
| `http`       | `{ allowHosts: [...] }` (up to 16 rules): hosts `http.request` may reach. Needed with `http` or `http-write`; each host must lie inside the run's `--http-allow-host` list.                                                                         |
| `browser`    | `{ allowHosts: [...] }` (up to 16 rules): private hosts `browser.page` may open; each must be in `--browser-allow-host`.                                                                                                                            |
| `shell`      | `true` gives `workspace.shell`. The run needs `--allow-tools ...,shell`, `--allow-shell` and a `--permission-mode`; every script goes to the run's approver (denied with no terminal).                                                              |

A check `command` is split into words without a shell (`node --test slug`; `"..."` groups words; no pipes). Exit 0 passes.

## What is checked before anything starts

Schema; duplicate stage ids and agent names; dependencies that name no stage; cycles (the loop is printed); write scopes; hosts without a matching tool and tools without hosts; model pools that do not exist; anything the plan asks for that the run does not grant; and **file conflicts**: any two agents that can run at the same time (same stage, or stages that do not depend on each other, directly or not) and can change files must have disjoint `writeScope`s, with the overlap listed. A reader never conflicts; an agent with no scope conflicts with every other writer; `isolation: "worktree"` is exempt. A refused plan starts nothing (exit 2). The plan file may be at most 512 KB.

`--dry-run` prints the validated DAG, the waves (what can start together), every agent, how many pairs can run side by side, and warnings (a worktree agent in a later stage sees only the last commit). It needs no sign-in.

## Running

Stages start when everything they depend on has passed. Agents of ready stages share the `maxParallel` slots. When every agent of a stage has finished, its gate runs. A failed stage skips its dependents with a reason (`Skipped: stage "b" failed.`). Cancel (Ctrl-C or the signal) and the timeout cancel every agent, remove every worktree and still write the report. An agent that ignores the cancel is given up on after 15 s.

```sh
clawai orchestrate --plan plan.json --dry-run
clawai orchestrate --plan plan.json --model kimi-k2.7-code --output-format stream-json
```

Flags: `--plan`, `--dry-run`, `--model`, `--provider`, `--backend-url`, `--allow-tools` (the ceiling; default `read,write,command,git,git-write`), `--allow-command`, `--http-allow-host`, `--browser-allow-host`, `--allow-shell`, `--shell-deny`, `--private-exclude` (files no agent opens; also read from `settings.json` in its `.vscode` folder, see [private files](wiki/features/private-files.md#in-the-command-line-and-the-sdk)), `--permission-mode`, `--max-parallel` (1 to 8, replaces the plan's `maxParallel`), `--output-format text|json|stream-json`. Each is described in [HEADLESS.md](HEADLESS.md#subcommands-and-their-flags). Exit codes: 0 passed, 1 failed, 2 plan refused or a usage mistake, 3 not signed in, 5 timeout, 6 an agent was refused because the account must change its password, 130 cancelled. There is no sandbox flag: the agents run unconfined.

## Events and reports

`stream-json` writes one line per event: `orchestrate.started`, `orchestrate.stage.started`, `orchestrate.stage.finished` (`status`, `reason`), `orchestrate.agent.started`, `orchestrate.agent.retrying`, `orchestrate.agent.finished` (`state`, `attempts`, `toolCalls`, `durationMs`, `files`), `orchestrate.gate`, `orchestrate.finished`. No event carries a prompt, a token or file content.

`<state>/orchestrate/<run>/report.json` (`schemaVersion: 1`) and `report.md` hold, per stage and agent: state, attempts, model, tool calls, duration, files changed, the agent's own report (cut to 1,500 characters), merge problems, and every check with the end of a failing check's output (600 characters, redacted). `<state>` is `CLAW_STATE_DIR`, else `~/.clawai`.

## Worked example

`docs/examples/orchestrate-tiny-lib.plan.json`: two modules built in parallel (`slug`, `count`, each with its own tests as a done check), then an `index` agent, then a gate that runs every test.

```text
$ clawai orchestrate --plan docs/examples/orchestrate-tiny-lib.plan.json --dry-run
Plan tiny-lib: A tiny CommonJS library with two independent modules, each with node:test tests, plus an index that re-exports both.
Workspace .; up to 2 agent(s) at once; onFailure stop; timeout 600s.

Order:
  1. modules
  2. integration

Stages:
  modules (starts first)
    - slug: read,write,command; slug/**; 15 calls, 240s; 1 check(s)
    - count: read,write,command; count/**; 15 calls, 240s; 1 check(s)
  integration (after modules)
    - index: read,write,command; index.js, index.test.js; 12 calls, 180s; 0 check(s)
    gate: all-tests = node --test

1 pair(s) of agents can run at the same time; no write scopes overlap.
```

The example file is checked by the same validator the command uses (the dry run above passes on version 1.148.0). `--dry-run` with `--output-format json` or `stream-json` prints one JSON line (`ok`, `order`, `waves`, `parallelPairs`, `warnings`) instead.

## Limits and honest notes

- Tokens are not reported: the SDK does not surface per-run token usage, so reports count tool calls and time.
- A worktree starts from HEAD, so it does not see files an earlier stage wrote and did not commit.
- Parallel agents share one backend account: `maxParallel` above the model's rate limit shows up as 429s.
- The orchestrator has no sandbox flag and does not offer `ssh`, `contract` or MCP tools to plan agents; use a single run for those.
- The `agent.team` tool the model sees is unchanged; the per-agent http, browser and shell options live on the code path the orchestrator uses (a model-made `spawn` cannot name them in its schema).
- Live comparison against a single-agent baseline: NOT RUN when this was written (providers answered out of credit); rerun it when capacity returns.

## Review when

- A field, limit or default of the plan format changes (`src/sdk/orchestrate-plan.schema.ts`, `src/sdk/orchestrate-plan.constants.ts`) or a flag of `clawai orchestrate` changes (`src/headless/orchestrate-cli.constants.ts`).
- The worked example `docs/examples/orchestrate-tiny-lib.plan.json` stops passing `--dry-run`.

Last verified: 2026-12-24 against version 1.148.0.
