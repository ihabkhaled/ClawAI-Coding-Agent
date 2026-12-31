# User acceptance checklist

What this is: the manual checklist a person walks before a release is called accepted. How to use it: run it against a loopback backend and against an HTTPS deployment, tick each line, and record the result in the delivery report. Never use production credentials in recordings or issue attachments ([TESTING.md](TESTING.md)). Which lanes cover which lines automatically: [Testing](wiki/testing/README.md). Approval mode names below are the labels in the composer: Plan, Ask for Approval, Auto Edit, Autonomous Scoped and Strict (`PLAN`, `ASK`, `AUTO_EDIT`, `AUTONOMOUS_SCOPED`, `ENTERPRISE_LOCKED`; `clawAI.permissionMode`).

## Connection and session

- [ ] With a backend that serves `/agent/runtime/protocol`, authenticate and
      confirm the connection remains healthy after V2 negotiation.
- [ ] Return 404, malformed JSON, V1-only versions, and a transport mismatch
      from `/agent/runtime/protocol`; confirm legacy chat and reviewed edits
      remain available without a connection error.
- [ ] Expire the access token during negotiation; confirm one refresh/retry.
- [ ] Cancel or switch account/backend during negotiation; confirm the stale
      result never enters extension state.
- [ ] Activate simulated local, WSL, SSH, Dev Container, Codespaces, web,
      virtual, untrusted, empty, and multi-root probes; confirm the manifest
      never overclaims write or shell capability.

- [ ] On a fresh profile, confirm only the connection gateway is visible; chat
      history, models, workspace status, suggestions, and composer are hidden.
- [ ] Keep the default Cloud choice (`https://claw-ai.co`) once, then repeat
      with Local (`https://claw.local`) and with Custom and an edited backend
      URL. Confirm each starts browser authorization without a VS Code input
      dialog.
- [ ] Confirm authorization progress disables duplicate Connect submissions and
      exposes one keyboard-focused Cancel action; a backend failure appears
      inline without revealing the workbench.
- [ ] Leave browser authorization unfinished for two minutes. Confirm it times
      out, restores Connect, and the next click opens a different fresh link.
- [ ] Connect to a loopback HTTP backend.
- [ ] Connect to a hosted HTTPS backend.
- [ ] Confirm non-loopback HTTP and credential-bearing URLs are rejected.
- [ ] Confirm Connect opens the ClawAI web app and no password is collected by
      the extension.
- [ ] Close/reopen the editor tab, create another VS Code window, reload, and
      restart VS Code; confirm the same SecretStorage session remains connected.
- [ ] Expire access token and confirm one refresh/retry.
- [ ] Log out while online and offline; local session clears in both cases.
- [ ] Configure two backend origins and confirm each loads only its own stored
      session. A failed Connect attempt must preserve the previously saved URL;
      a direct settings change must clear the old account before validation.
- [ ] Reconnect after logout and confirm retained tabs contain no prior-account
      transcript or late-arriving history.

## Models and chat

- [ ] Entitled active models appear with capabilities and local/connected state.
- [ ] AUTO omits a manual provider/model.
- [ ] Manual selection persists per workspace and falls back to AUTO if removed.
- [ ] Change models and immediately send queued prompts. Confirm each response
      uses the model shown when that prompt was submitted and never displays
      events or failures from an older run on the same thread.
- [ ] Installed Ollama and ready llama.cpp models appear once in the local group.
- [ ] Streaming text, progress, validation, repair, and provider/model
      attribution render incrementally in one response without repeated
      transport messages.
- [ ] Cancellation stops the local request and calls backend cancellation.
- [ ] History opens persisted messages.
- [ ] The top ClawAI action creates independent editor tabs, each tab title
      follows its conversation subject, and the history selector restores a
      thread in the selected tab.
- [ ] Prompt, activity, file, response, and conversation token counters remain
      visible while streaming and distinguish reported values from estimates.
- [ ] Compare enforces two to five models; judge mode shows judged output.
- [ ] Compare draws one card per model as that model starts, fills each card as
      it writes (Connecting, Thinking, Writing, Finishing), shows "The judge is
      ranking the answers…" while the judge works, then the verdict with a winner,
      ranks, scores and the rationale. Focus stays in the prompt box throughout;
      a screen reader hears each phase change but not the answer text.
- [ ] Paste a screenshot, drop a source file, and select a video. Confirm each
      appears as a removable accessible chip, remains visible on its submitted
      user message, uploads with progress, and reaches chat/agent/compare.
- [ ] Retry an attachment request and confirm the original immutable files are
      reused. Reload the view and confirm attachment bytes were not persisted.
- [ ] Reject a file over 50 MiB, more than 10 files, and a batch over 100 MiB
      before upload.
- [ ] Submit two prompts, then use Arrow Up and Arrow Down to traverse the local
      prompt history without recalling attachment bytes.

## Context and safety

- [ ] Selection, active-file, workspace, and no-context modes work.
- [ ] Smart context with no active editor uses the trusted workspace or empty
      context without showing “Open a file before running this command.”
- [ ] Context receipt matches files sent and shows limit exclusions.
- [ ] `.env`, secret-like files, `.git`, dependencies, outputs, and binary files
      never enter context.
- [ ] Untrusted workspace blocks collection and edits but permits read-only chat.
- [ ] `.clawai` initialization creates all documented files without overwrite.
- [ ] Profile-wide rules and skills open and affect project workflows.

## Edits

- [ ] Plan mode returns a read-only implementation plan and never applies files.
- [ ] An exported Markdown plan can be edited and adopted back, and naming a
      superseded revision is refused as stale.
- [ ] A run started in Plan mode resumes in Plan mode after a window reload,
      even if the workspace setting has since been switched to Auto.
- [ ] In Ask for Approval, choose **Always allow in this workspace** once;
      confirm later prompts, panel changes, a VS Code reload, and restart do not
      show it again.
- [ ] Confirm final file changes and commands still require their own approval
      in Ask for Approval mode.
- [ ] Accept edits and Auto skip their documented routine prompts.
- [ ] Shift+Tab in the message box cycles Manual, Accept edits, Plan; it never
      reaches Auto or Bypass, and does nothing in Strict.
- [ ] From Plan, refusing the Auto warning leaves the mode at Plan.
- [ ] Auto requires one in-workbench confirmation ("Enable
      Auto mode"), then skips repeated routine context/generation
      prompts and applies validated file changes without another prompt.
- [ ] Development commands: Plan refuses them; Strict, Ask for Approval and
      Auto Edit ask for explicit in-workbench review of each one, including
      command-only plans; Autonomous Scoped runs `workspace.command` inside the
      workspace without asking but still asks before commits, pushes, deletes
      and MCP calls ([PERMISSION_MATRIX](PERMISSION_MATRIX.md)).
- [ ] Generate/fix/tests/docs produce a strict plan.
- [ ] Send `say hi` in Agent mode and receive a normal reply with no edit error.
- [ ] Confirm a model response using `contents` creates or updates the intended
      file after normal validation and final approval.
- [ ] Invalid, absolute, traversal, secret, or oversized targets are rejected.
- [ ] File creation and edits do not open editor tabs automatically.
- [ ] **Review changes** opens every staged before/after diff on demand from
      final approval and the completed file receipt.
- [ ] Reject applies nothing.
- [ ] Approve applies all changes atomically.
- [ ] In a multi-root workspace, review changes for the second root and open the
      diff. Confirm apply remains in that root; switching roots cancels the old
      approval.
- [ ] Change an open unsaved file while its approval is visible. Confirm apply
      stops and requires a new diff review instead of overwriting the buffer.
- [ ] Confirm edits, command working directories, and command path arguments
      cannot escape through a symlink whose target is outside the workspace.
- [ ] Session undo restores create/update/delete before-state.
- [ ] Safe requested commands appear in the activity timeline, run in a visible
      task terminal, report non-zero exits, and stop on cancellation.
- [ ] Chained, destructive, privileged, or mutating Git commands are rejected.
- [ ] Inline interpreter programs and command arguments outside the workspace
      are rejected.

## Accessibility and presentation

- [ ] Grant an external output folder from More settings, request a Markdown
      deliverable at its absolute path, and verify a final-diff approval appears
      even in Autonomous Scoped mode.
- [ ] Revoke that grant and verify queued writes fail. Verify external deletes,
      external commands, traversal, sensitive names, and symlink escapes fail.

- [ ] The Marketplace listing uses the cat-with-laptop icon.
- [ ] The Activity Bar and editor-title action use the three-scratch mark,
      render white on dark themes and dark on light themes, and
      remain distinct at 16–24 px.
- [ ] The route and coding activity remain a compact line until details are
      explicitly expanded.
- [ ] Keyboard reaches skip link, route toggle, model tray, composer, and actions.
- [ ] Focus is visible and live updates are announced.
- [ ] Light, dark, and high-contrast themes remain readable.
- [ ] 200% zoom and narrow sidebar avoid horizontal loss.
- [ ] Arabic and Persian layouts are usable RTL.
- [ ] All 13 locales load without missing-key errors.

## Release

- [ ] `npm run check`, `npm run test:host` (on Linux or `npm run
test:host:container`), `npm run test:playwright`, the runtime audit
      (`npm audit --omit=dev --audit-level=high`), and VSIX packaging pass.
      `npm run test:vscode` and the live lanes are optional extra evidence
      ([TESTING.md](TESTING.md)).
- [ ] Clean-profile VSIX install activates within budget.
- [ ] The versioned VSIX exists under `builds/` and contains no source, tests,
      maps, coverage, secrets, or nested package.
- [ ] The matching GitHub Release tag exists and contains the versioned VSIX.

## Command line against a scripted local server

What this proves, and what it does not. `node scripts/local-cli-proof/run.mjs` runs the real built command line (`dist/headless.mjs`, build it with `node esbuild.mjs`) against a **fake ClawAI server written for the test** that listens on 127.0.0.1. **No model, no provider and no claw-ai.co were used: no request leaves the PC and no money is spent.** The fake plays the part of the model with a fixed script, so these runs prove the command line, its tools and its recovery. They do not prove that a real model would choose those tool calls, and the real server's answers and numbers are only as faithful as the fake (`scripts/local-cli-proof/fake-clawai.mjs`). A real-model check is still needed for those.

Result of the last run (2026-12-24, Windows 11, Node 24, every scenario passed; `LOCAL_PROOF_OUT=<file>` writes this table):

| Scenario                | Simulated                            | Real                                                                                                        | Proof                                                                                                                                                                    |
| ----------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `contract-checks`       | the model's tool call                | the command line, the `workspace.contract` tool, a local API with two deliberate breaks                     | both breaks are reported (a string `id` inside the `/items` list, a string `total` in `/stats`); `/health` passes; the POST in the file is skipped; the API saw only GET |
| `sub-agent`             | the lead's and the child's replies   | a `reviewer` agent file, the spawn, the child's own thread and run, its file read                           | the child's prompt holds the agent file text, it ran on another thread and read `notes.txt`, the lead got its report                                                     |
| `resume-and-follow-ups` | the replies                          | `--resume`, `--continue`, the saved thread, `clawai chat` on a pseudo terminal (no window)                  | all runs on one thread, no new thread; `--continue` in another workspace is refused; text typed during a run is dropped; the next message redirects the agent            |
| `cut-connection`        | the replies                          | a local proxy stopped for 2.5 s and started on the same port, the stream reconnect                          | the stream reconnects from the last event, each tool runs once, the run completes                                                                                        |
| `fallback-after-429`    | the 429 answers                      | the retries, the fallback switch                                                                            | four tries on the limited model with one idempotency key, then the fallback model completes; with no fallback the exit is 1 with a rate limit message                    |
| `usage-numbers`         | the token numbers the server reports | the pass-through of events, `clawai --usage`                                                                | what the run reported (in, out, cached, cache written) equals what `--usage` shows afterwards for day, week and month; cached is a part of the input                     |
| `ssh-read`              | the model's calls                    | the real `ssh` program, a real `sshd` in a throwaway container, the approval questions on a pseudo terminal | answered y, n, y: the server saw only the two fixed commands, the declined call and an unknown `exec` never reached it; with no terminal every connection is denied      |

Known limits found by this run (not hidden):

- The command line prints **no** token or cache numbers at the end of a run. They are only in the `runtime` events of `--output-format stream-json` (the `model.usage` event name and its field names are the fake's; the real server's names are unconfirmed). `--usage` is the place to read totals.
- `workspace.contract` compared nothing for a response that is a list. Fixed on 2026-12-24: a documented list is checked through its first 20 items. A body whose schema is missing or says something else is still not compared.
- `ssh-read` needs an `sshd`. The Alpine image of `tests/live-process/fixtures/sshd` needs the network to build, so this run used the local image named in `CLAW_SSHD_IMAGE` (default `ghcr.io/ai-dock/comfyui:latest`, which has `sshd`) with the fixture's `sshd_config` and logging shell, no network used.
- The chat scenario watches the server, not the screen: the Windows pseudo terminal repaints only what changed, so screen text cannot say when a run is over.

## Where the code and tests are

Automatic cover for many of these lines: `tests/playwright` (webview), `tests/vscode-e2e` (real VS Code), `tests/extension-host`, and the unit suites named in [TESTING.md](TESTING.md). Lines about the Marketplace icon, screen-reader announcements and 200% zoom are judged by eye; the webview lane covers themes, right-to-left and narrow widths (`tests/playwright/device-matrix-layout.e2e.ts`). Whether a full pass was recorded for a recent release: _Unknown - ask the owner and record the answer._

## Review when

- A composer control, approval mode or connection step is added, renamed or removed.
- A limit named here changes (attachment size and count, compare model count, authorization time-out).
- A release lane is added to or removed from the Release section.

Last verified: 2026-12-24 against version 1.148.0.
