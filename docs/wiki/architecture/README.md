# Architecture

What this answers: how the extension is layered, how one request travels from a prompt to an answer, and where state lives.

Part of the [project wiki](../index.md). One canonical home per fact - link to it, never copy it. Current truth, history and future intent are kept apart and labelled.

The full description is [docs/ARCHITECTURE.md](../../ARCHITECTURE.md). Every folder and service family, with its entry file, callers and tests, is in the [module map](../../../context/module-map.md). This page is the short version.

## What it is

A client. The extension, the `clawai` command line and the SDK run on the user's machine and talk to one ClawAI backend over HTTPS. The backend owns users, sessions, threads, models, quotas and inference; the extension owns the editor side: context, tools, approvals, edits and local state ([services](../services/README.md)).

## Layers

Three bundles are built from one source tree (`esbuild.mjs`): the editor extension (`src/extension.ts`), the command line (`src/headless/headless-main.ts`) and the SDK (`src/sdk/index.ts`). The layers, from the bottom:

1. `src/core`: pure logic (policy, redaction, session vault, runtime protocol). Never imports `vscode`.
2. `src/backend`: HTTP clients and their Zod contracts. The command line and the SDK reuse it.
3. `src/infrastructure`: adapters to VS Code and to the machine (tool executors, terminals, browser driver, MCP transports).
4. `src/services`: the wiring and the features, built in `extension.ts`.
5. `src/views` and `src/webview`: tree views, status bar and the chat panel.
6. `src/sdk` and `src/headless`: a host-free runtime and the command line. `tests/unit/sdk-host-free.test.ts` fails if either reaches `vscode`.

`eslint.config.mjs` enforces no import cycles, no `vscode` in `core`, `sdk` and `headless`, and no value import of `views` or `webview` from the lower layers. "Imports point down only" is the intent, not a guarantee; the module map lists the exceptions.

## One run, from prompt to answer

1. The user sends a prompt from the chat panel, a command, `@clawai` or the command line. `AgentCoordinator` (`src/services/agent-coordinator*.ts`) picks it up.
2. Bounded workspace context is collected (paths are filtered before any file is read) and a receipt records what was included.
3. The extension asks `GET /agent/runtime/protocol` whether Runtime V2 is available. If yes it starts a run (`POST /chat-messages/runtime/runs`); otherwise it uses the older chat path.
4. It reads the ordered event stream (SSE) with resume. Each tool request goes to `RuntimeToolDispatcher`, which admits it, checks the budget and repetition guard, evaluates policy and, when policy says ask, shows an approval card.
5. An approved tool runs in its executor; the result goes back to the backend (`.../results`). Steering and cancel use their own routes.
6. The run ends on one of five terminal events (`run.completed`, `run.failed`, `run.cancelled`, `run.blocked`, `run.paused`). The panel shows the answer, the changed files and what the run used.

Edits are staged as a preview, re-checked for Workspace Trust, containment and the reviewed before-state, then applied as one `WorkspaceEdit`, with undo.

Sources: [ARCHITECTURE](../../ARCHITECTURE.md) ("Runtime Protocol V2", "Data flow", "Run lifecycle"), [runtime-v2-runs](../features/runtime-v2-runs.md), [permission-modes-approvals](../features/permission-modes-approvals.md).

## Where state lives

- Tokens and keys: VS Code secret storage. Small flags and records: VS Code global and workspace state. Journals, plugins and mailbox: the extension's storage folder. Project rules: `<workspace>/.clawai/`. Command line state: `~/.clawai` or `CLAW_STATE_DIR`.
- Conversations, messages, files and quotas are on the backend, not on the machine.
- The names of every key and file are in [infra: environment variables](../infra/environment-variables.md) and the full explanation, with bounds and retention, is in [data](../data/README.md).

## Limits

- Whether the backend half of zero retention works cannot be checked from this repository.
- Who owns each module: _Unknown - ask the owner and record the answer._

Review when: a layer rule in `eslint.config.mjs`, an entry point in `esbuild.mjs`, the run protocol or a state store changes.
Last verified: 2026-12-24 against version 1.148.0.
