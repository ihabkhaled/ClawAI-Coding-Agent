# Live tool scenarios (real VS Code lane)

What this is: a real VS Code, with the packaged VSIX in a throwaway profile, signed in to a live ClawAI stack, asked to use the opt-in tools (`http.request`, `workspace.shell`, the browser, the plan and the gate runner) with a real model. It is not in CI and not in `npm run check`. Where it sits among the other lanes: [TESTING.md](TESTING.md).

How to use it: run one scenario at a time, after `npm run package` in this checkout. Needs a running ClawAI stack and an account. It refuses to start on Windows or macOS, because a new editor window takes focus from whatever is on screen (rule 19 in [RULES.md](RULES.md)); run it on Linux, under `xvfb-run`. `npm run test:vscode:container` does not pass the `CLAW_LIVE_*` variables into its container, so it cannot run this lane.

```
NODE_OPTIONS=--use-system-ca CLAW_LIVE_PASSWORD="$ADMIN_PASSWORD" \
CLAW_LIVE_SCENARIO=server-browser CLAW_LIVE_MODELS='kimi k2.7' \
npx playwright test --config playwright.vscode.config.ts live-session
```

Scenarios (`tests/vscode-e2e/live-tool-scenarios.ts`): `server-browser` (start a server, test it with `http.request`, open it with the browser, report console errors), `plan-gates` (plan, then run the quality gates before finishing), `approval-cards` (the approval card for a shell script and for a browser open must read as text). A fourth, `approval-queue` (send a second message while the first waits for approval; run with `CLAW_LIVE_APPROVAL=ASK` and a prompt that writes a file), lives in `tests/vscode-e2e/live-session.e2e.ts`. A fifth, `rich-answers` (`tests/vscode-e2e/live-rich-answers.ts`), asks five short Chat questions and checks Model effort, the live preview, an attachment sent in pieces, web sources, a made file and a chart; it needs `chat.effortEnabled`, `chat.agentPreviewEnabled` and `chat.richAnswersChartsEnabled` on the server, and writes `rich-answers-checks.txt`. In a container, start the `clawai-coding-agent-host-tests` image with the `CLAW_LIVE_*` variables, `--add-host claw.local:host-gateway` and `NODE_EXTRA_CA_CERTS`. Output: `scenario-checks.txt` (PASS/FAIL), `approval-cards.txt` plus a screenshot per card, a screenshot per tool card, written to `CLAW_LIVE_OUT` (a new temporary folder when unset).

Environment variables (names only, read by `tests/vscode-e2e/live-session.e2e.ts`): `CLAW_LIVE_PASSWORD` (required; the lane skips without it), `CLAW_LIVE_EMAIL`, `CLAW_LIVE_BACKEND_URL` (defaults to the local development stack), `CLAW_LIVE_MODELS` (a comma list of model names as the picker shows them), `CLAW_LIVE_SCENARIO`, `CLAW_LIVE_PROMPT` (use `{dir}` for the per-model folder), `CLAW_LIVE_APPROVAL`, `CLAW_LIVE_EFFORT`, `CLAW_LIVE_WAIT_MS`, `CLAW_LIVE_OUT`, `CLAW_LIVE_VSIX` (a package other than this checkout's). A backend signed by a local certificate authority needs `NODE_OPTIONS=--use-system-ca`.

Stop after two answers of 429, 402 or PROVIDER_CREDIT_EXHAUSTED. A run that ends on the provider fails its scenario.

## What the editor chat can call, versus the command line only

| SDK tool            | Editor equivalent                                                     | Status                                                              |
| ------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `browser.page`      | `workspace.browser` (Playwright, richer)                              | already there; sites via `clawAI.browserOrigins`                    |
| `process.watch`     | `workspace.process` plus background `workspace.command`               | already there                                                       |
| `code.gates`        | `workspace.quality`                                                   | already there                                                       |
| `task.plan`         | `workspace.planning` set-tasks                                        | partly: no done-check binding                                       |
| `agent.team`        | `runtime.agents`, `runtime.flagship`                                  | partly: no team tool                                                |
| `http.request`      | none                                                                  | wired now, off by default (`clawAI.tools.httpAllowHosts`)           |
| `workspace.shell`   | none                                                                  | wired now, off by default (`clawAI.tools.shellEnabled`)             |
| `knowledge.context` | `knowledge.context` (`src/infrastructure/knowledge-tool-executor.ts`) | wired: read-only search over the folder's rules, skills and docs    |
| `vision.describe`   | browser screenshots reach the model as files                          | not wired in the editor; offered by the command line with `--image` |

## Limits

- Live model capacity is limited: one scenario at a time. Which models count as tool-capable for a release: _Unknown - ask the owner and record the answer._
- The table above was checked against the tool names in `src/core/runtime/runtime-operation-classification.ts` on 2026-12-24; the "partly" rows (`task.plan`, `agent.team`) were not re-derived. `vision.describe` needing the backend to keep image `fileIds` was not re-verified.

## Where the code and tests are

`tests/vscode-e2e/live-session.e2e.ts`, `tests/vscode-e2e/live-tool-scenarios.ts`, `tests/vscode-e2e/live-approval-queue.ts`, `tests/vscode-e2e/vscode-harness.ts`, `playwright.vscode.config.ts`. Settings the scenarios write into the throwaway profile: `clawAI.tools.httpAllowHosts`, `clawAI.browserOrigins`, `clawAI.tools.shellEnabled`.

## Review when

- A scenario is added, renamed or removed in `live-tool-scenarios.ts`, or a `CLAW_LIVE_*` variable changes.
- An SDK tool gains or loses an editor equivalent.

Last verified: 2026-12-24 against version 1.148.0.

The development containers compile the main folder as it is, so another agent's unfinished edit can stop a service in the middle of a run (`ENTITLEMENTS_UNAVAILABLE`, or research with no results). Mount the services' `src` from a detached worktree that matches the images, and restore them afterwards.
