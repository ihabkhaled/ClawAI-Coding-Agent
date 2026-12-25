# Check of the features added in 1.147 to 1.151 (2026-12-24)

Do the new features start from their real entry point? Version checked: 1.151.0 plus the changes in
[goal, review and merge](../changes/2026-12-24-goal-review-merge-runs.md).

## How it was checked

- **Editor:** VS Code 1.151.1 on Linux, inside a container under `xvfb`. No window on a developer PC.
- **Server:** the repository's fake backend. No account, no real model, no paid call.
- **Command line and logic:** vitest, on Windows.
- **Product defects found:** one (a review in which every reviewer failed said "0 findings"). Fixed.

PASS means only what the "What was run" column says. For most palette commands it means the command
answered visibly: a prompt, a list, a dialog or a plain message. It does not mean the whole feature
was finished end to end.

## Goal mode, review and merge conflicts

Spec: `tests/vscode-e2e/goal-review-merge.e2e.ts`; handler test:
`tests/unit/review-merge-starts-run.test.ts`.

| Feature                            | Entry point                                   | What was run                                                   | Result |
| ---------------------------------- | --------------------------------------------- | -------------------------------------------------------------- | ------ |
| Goal mode                          | ClawAI: Work Until My Checks Pass (Goal Mode) | Form filled, Start pressed, agent run sent, check passed       | PASS   |
| Review my changes                  | ClawAI: Find Problems in My Git Changes       | Cost confirmed, four reviewer runs sent                        | PASS   |
| Review with every reviewer failing | the same                                      | Handler test: the message says the review did not run, and why | PASS   |
| Merge conflict help                | ClawAI: Resolve Merge Conflicts               | Real git conflict, one model question, resolution offered      | PASS   |

## Commands in the editor

Spec: `tests/vscode-e2e/new-features-smoke.e2e.ts`. Each command is run from the palette. An open
palette does not count as an answer.

| Command (all start with "ClawAI:")         | What was seen                                                 | Result |
| ------------------------------------------ | ------------------------------------------------------------- | ------ |
| What Can I Do Here?                        | List of actions                                               | PASS   |
| Connect a Platform                         | List of platform entries                                      | PASS   |
| Show Connected Platforms                   | "No platform is connected yet"                                | PASS   |
| Show What ClawAI Changed                   | "There are no ClawAI file changes to review"                  | PASS   |
| Undo Files from ClawAI's Last Run          | The same message. Undo of a real edit: not run                | PASS   |
| Fix Last Terminal Failure with ClawAI      | Says no failure was found                                     | PASS   |
| Fix Selected Output with ClawAI            | Asks for selected output                                      | PASS   |
| Open the Plan to Comment and Approve       | Asks to open the conversation first                           | PASS   |
| Manage Agent Worktrees                     | "Checking the agent worktrees"                                | PASS   |
| Show What I Did on a Day                   | Day picker                                                    | PASS   |
| Import From Other Coding Agents            | "Nothing to import"                                           | PASS   |
| New Spec                                   | Asks what to build                                            | PASS   |
| Start Debug Mode                           | Asks for the bug                                              | PASS   |
| Set Up Second-Opinion Models               | Model picker                                                  | PASS   |
| Watch CI and Fix Failures                  | "It is off. Turn it on?"                                      | PASS   |
| Check Pull Requests Waiting for Me         | "It is off. Turn it on?"                                      | PASS   |
| Save Answer or Selection as                | Format list. Writing a file: not run here                     | PASS   |
| Convert Mermaid Diagram to a File          | "No Mermaid diagram found"                                    | PASS   |
| Draw a Diagram of This Folder or File      | Model asked; the scripted reply is no diagram, and it says so | PASS   |
| Follow the Agent in the Editor             | "Following is on"                                             | PASS   |
| Show the Rules in Use for the Current File | "No rule files were found"                                    | PASS   |
| Let Another Model Approve Routine Actions  | Model picker                                                  | PASS   |
| Add database connection                    | Engine list. Connecting: not run                              | PASS   |
| Use My ClawAI Connections                  | Consent dialog                                                | PASS   |
| Branch Conversation                        | "Open a conversation to branch first"                         | PASS   |
| Turn Failure Reports On or Off             | Says the server does not offer it                             | PASS   |
| Start a Platform Workflow                  | Workflow list                                                 | PASS   |
| Show Project Notes                         | Notes list                                                    | PASS   |
| Create an image with ClawAI                | "Your account has no model that can create this"              | PASS   |
| Write Commit Message                       | Model asked; the scripted reply is refused, and it says so    | PASS   |
| Draw a Code Map                            | Asks what to map                                              | PASS   |
| Explain This Symbol                        | Model asked, progress shown. The page itself: not checked     | PASS   |

27 passed in one run of the whole spec. The other 5 failed there through a defect in the spec itself
(it waited on a palette that had already closed) or the lane restarting, and passed in the next run.

## Command line

| Feature                                           | Entry point                    | What was run                                                   | Result |
| ------------------------------------------------- | ------------------------------ | -------------------------------------------------------------- | ------ |
| Private files and `--private-exclude`             | `clawai -p`                    | `tests/integration/new-cli-features.test.ts` (fake server)     | PASS   |
| `--limit` out of range                            | `clawai -p`                    | The same file: exit 2, nothing sent                            | PASS   |
| `--prompt-file`                                   | argument parser                | `headless-args-prompt-file.test.ts`                            | PASS   |
| Piped input                                       | argument parser, input reader  | `piped-input.test.ts`, `headless-scripts.test.ts`              | PASS   |
| `--output-schema`, `--answer-file`, `--max-spend` | run options                    | `headless-scripts.test.ts`                                     | PASS   |
| Done checks                                       | run options                    | `done-checks-cli.test.ts`                                      | PASS   |
| `clawai chat`                                     | chat loop with a fake terminal | `chat-cli.test.ts`. A real terminal: SKIPPED, none in this run | PASS   |
| `--sandbox`                                       | argument parser                | `headless-args-sandbox.test.ts`. A real sandbox: SKIPPED       | PASS   |

## Other changes, checked by their tests only

| Feature                                     | What was run                                                                                | Result |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- | ------ |
| Sign-in form shows the saved server (1.151) | `tests/playwright/connection.e2e.ts`, hidden browser                                        | PASS   |
| Sign in and get an answer in the editor     | `tests/vscode-e2e/fake-backend-signin.e2e.ts`                                               | PASS   |
| Helper agent falls back to another model    | `agent-team-model-fallback.test.ts`                                                         | PASS   |
| Several conversations at once               | `generation-scheduler.test.ts`, `run-limit.test.ts`. Two live runs in the editor: not run   | PASS   |
| Command sandbox on by default               | `command-sandbox-default.test.ts`. A real sandbox: SKIPPED                                  | PASS   |
| Database tool                               | `database-profiles-feature.test.ts`, `database-tool-gate.test.ts`. A real database: SKIPPED | PASS   |
| Several files in one step                   | `file-transaction-flat.test.ts`, `vscode-filesystem-multi-file-transaction.test.ts`         | PASS   |
| Approval cards                              | `approval-card.test.ts`, `approval-broker-per-run.test.ts`                                  | PASS   |
| File and media creation, Save again         | `media-creation*.test.ts`, `g2-media-kept-after-failure.test.ts` (fakes)                    | PASS   |

## Not checked

| What                                                                 | Why                              |
| -------------------------------------------------------------------- | -------------------------------- |
| Real models and the real server                                      | No paid calls in this check      |
| Creating real media                                                  | Costs money                      |
| Signing in to outside platforms (GitHub, Jira and others)            | Needs real accounts              |
| Watch CI and pull request review after turning on                    | Needs a real repository host     |
| Tab completion, suggested next message, comment requests, keep awake | Off by default; not driven       |
| Browser tests in Firefox, Chrome and Edge                            | Not run                          |
| Desktop control                                                      | Switched off; checked separately |
| Windows and macOS editors                                            | The editor lane is Linux only    |

## One security point: git through `node`

In a headless run that allows only `node`, `npm` and `npx`, a direct `git` command is refused, but a
`node` command can start git.

**This is a known limit, not a hole.** `--allow-command` matches the program name only.
[HEADLESS.md](../HEADLESS.md) says an allowed program such as node can run any code, and that
commands are not contained. The sandbox is the containment.

[SECURITY.md](../SECURITY.md) says inline interpreter programs are rejected. That holds for the edit
proposal flow only, not for the command tools of the command line, the SDK and agent runs. That
sentence should say so. No permission was changed.
