# Runtime Studio onboarding

What this is: what a person or an admin needs to know before the extension's agent runtime runs: where it connects, how approvals work, which tools need a program on the machine, how big one run may be, and what is kept. It describes the code at version 1.148.0; for what has been tested see [TESTING.md](TESTING.md), for supported hosts [SUPPORT_MATRIX.md](SUPPORT_MATRIX.md).

## Connection and models

Choose Cloud, Local or Custom separately for the Backend and Frontend. Cloud resolves to `https://claw-ai.co`. The default for both the backend and frontend settings is Cloud (`clawAI.backendEnvironment` and `clawAI.frontendEnvironment`, since 1.118.0; owner decision 2026-11-28). Developers switch to Local (`https://claw.local`). An existing install that used Local keeps Local: a one-time migration writes `LOCAL` explicitly on first activation after the update. Backend traffic owns authentication, entitlement, routing, provider credentials, inference, compare, judge, and research. The extension never asks for provider secrets.

Cloud and local models use the same Runtime Protocol V2. Capability truth comes from the selected execution target, not from model-specific UI branches. If Runtime V2 negotiation is unavailable, the extension visibly retains the supported V1 path.

## Workspace and permissions

Open the intended folder, review VS Code Workspace Trust, and choose Plan, Manual, Accept edits, Auto, or Strict in the mode selector beside Send (`clawAI.permissionMode`: `PLAN`, `ASK`, `AUTO_EDIT`, `AUTONOMOUS_SCOPED`, `ENTERPRISE_LOCKED`; default `ASK`). Per-operation decisions: [PERMISSION_MATRIX](PERMISSION_MATRIX.md). Approval scopes bind the account, backend, workspace, target, Workspace Trust, policy epoch, exact effect, and expiry (a grant lives at most 24 hours; `src/core/policy-grants.ts`). Changing any binding invalidates pending authority.

External output folders require a separate explicit grant. A planning request never grants execution. Commit, push, deployment, publication, production writes, and elevation are separate effects.

## Runtime dependencies

- Command and process tools use direct executable plus argument arrays; they do not accept arbitrary shell text.
- PTY support uses the packaged native dependency for the current extension host.
- Browser operations require a compatible Playwright Chromium installation, or the engine named in `clawAI.browser.engine` (`chromium` by default; `chrome`, `msedge` or `firefox`). Navigation is origin-scoped; downloads are disabled unless policy explicitly enables them.
- Containers require a discovered Docker or Podman engine. The agent acts only on resources it owns (`src/core/container-operation.ts` records an ownership receipt with a labels hash).
- Database profiles store credentials in VS Code Secret Storage. Read and write statements are classified separately; production mutation is disabled unless policy explicitly enables it.
- Native elevation requires an installed, signed helper and interactive OS consent. Missing or headless helpers fail closed.

## Effort modes

Every run is bounded by a `RunBudget` — model turns, tool calls, tool rounds,
repair attempts, wall clock, output bytes and tool-result bytes. Until 0.54.0
that budget was one hardcoded constant, so a one-line edit and a cross-service
feature were allowed to spend exactly the same amount. The numbers live in
`src/core/effort-mode.ts`.

`clawAI.effortMode` now selects it. Six modes, weakest to strongest:

| Mode     | Model turns | Tool calls | Tool rounds | Repairs | Wall clock | Output | Tool result |
| -------- | ----------- | ---------- | ----------- | ------- | ---------- | ------ | ----------- |
| `LOW`    | 6           | 10         | 8           | 0       | 5 min      | 1 MiB  | 128 KiB     |
| `MEDIUM` | 24          | 50         | 40          | 1       | 15 min     | 2 MiB  | 256 KiB     |
| `HIGH`   | 40          | 90         | 80          | 1       | 30 min     | 4 MiB  | 512 KiB     |
| `MAX`    | 56          | 130        | 88          | 1       | 60 min     | 8 MiB  | 1 MiB       |
| `XHIGH`  | 60          | 160        | 90          | 1       | 90 min     | 12 MiB | 1 MiB       |
| `ULTRA`  | 100         | 250        | 100         | 1       | 120 min    | 16 MiB | 1 MiB       |

`ULTRA` is the default (`clawAI.effortMode`). It is never smaller in any
dimension than the budget every run used before effort modes existed (40 model
turns, 100 tool calls, 100 tool rounds, the same time and byte caps), and it buys
the protocol ceiling of 100 model turns. Selecting less is opt-in. `MEDIUM` and
`HIGH` were doubled after real edit-heavy sessions ran out of turns.

The modes are not decorative labels. `effort-mode.test.ts` fails if any two
resolve to the same budget, if a stronger mode buys less of any dimension, if
the default buys less than the historical constant, or if `ULTRA` stops buying
the 100-turn protocol ceiling.
`runtime-studio-effort-budget.test.ts` fails if the runtime stops sending the
selected mode's budget to the transport.

Two limits are the schema's, not the ladder's. `maxRepairAttempts` is bounded
`0..1`, so it cannot form a six-step ladder — `LOW` spends it and every other
mode keeps its single repair. Wall clock, output bytes and tool-result bytes
were already pinned at the schema ceiling before effort modes existed, so the
ladder reaches that ceiling at `ULTRA`.

Each run's trace and journal record the mode in force, so cost can be
attributed to the setting that chose it, and two runs at different efforts
produce different policy snapshot hashes.

## Speed modes

`clawAI.speedMode` bounds how many workspace **metadata lookups** — the
containment check and the stat — are in flight while context is assembled.

| Mode   | Lookups in flight |
| ------ | ----------------- |
| `1X`   | 1 (default)       |
| `1.5X` | 4                 |
| `2X`   | 8                 |

Reading a file's bytes is deliberately excluded. It stays serial and conditional
on the running byte total, so a run never pulls a near-limit candidate into
memory just to discard it. Approvals, writes, commands, and the set of files
that end up in context are identical at every speed — asserted by a test that
compares the produced context across all three modes under a truncating byte
limit.

## Privacy and evidence

Runtime journals are encrypted with a random key held in VS Code Secret Storage. Evidence exports are sanitized, exclude hidden reasoning and credentials, and include an integrity hash chain. Remote telemetry is off by default: run traces leave the machine only when you set `clawAI.telemetryEndpoint`, and opt-in failure reports (`clawAI.diagnosticReports`, off by default) need the setting and a recorded consent; an enterprise policy can set telemetry to `off`, `local-only` or `explicit-remote`. See [Observability](wiki/observability/README.md).

## Recovery

Durable runs can resume only after account, workspace, target, policy, files, Git HEAD, and owned process/service state are revalidated. An uncertain non-repeatable effect blocks replay and requires a new decision. Users can inspect, safely export, or delete journals from the Runtime Studio.

## Limits

- The numbers above are read from the code. None of the runtime dependencies (containers, the native elevation helper, database profiles) is exercised against a real engine by `npm run check`; see [TESTING.md](TESTING.md).
- Whether a native elevation helper is shipped or planned: _Unknown - ask the owner and record the answer._

## Where the code and tests are

`src/core/effort-mode.ts`, `src/core/speed-mode.ts`, `src/core/policy-v2.ts`, `src/core/policy-grants.ts`, `src/core/enterprise-policy.ts`, `src/services/runtime-run-recovery.ts`, `src/services/database-profile-vault.ts`, `src/infrastructure/vscode-run-journal-adapter.ts`. Tests: `tests/unit/effort-mode.test.ts`, `runtime-studio-effort-budget.test.ts`, `speed-mode.test.ts`, `workspace-context-speed.test.ts` (all in `tests/unit/`).

## Review when

- A budget number in `effort-mode.ts` or a speed-mode width changes.
- A permission mode, a default environment (`clawAI.backendEnvironment`) or a telemetry default changes.
- A new runtime dependency (a program a tool needs) is added.

Last verified: 2026-12-24 against version 1.148.0.
