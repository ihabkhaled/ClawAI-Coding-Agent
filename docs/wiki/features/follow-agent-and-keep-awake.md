# Follow the agent, and keep the computer awake

> Two user settings, both off by default. One shows each file the agent reads or changes in the editor. The other stops the computer from sleeping while the agent works.

## Why

- **Business:** a long run that dies because the laptop slept is paid for and lost. Users coming from Zed expect both features.
- **Product:** before, the panel named the files but you had to open them yourself. Now the editor goes to the file and line, and leaves you alone as soon as you start working.
- **Technical:** nothing new had to be exposed. The run's event timeline in `ExtensionState` already carries each file call and its outcome.

## Follow the agent

- Command **Follow the Agent in the Editor (On or Off)** (`clawAI.followAgent.toggle`), or the setting `clawAI.followAgent.enabled` (default `false`, machine scope). The status bar shows the state during a run; a click turns it off, or resumes it when paused.
- `src/core/followed-file.ts` reads the path and lines from a `workspace.files` call. `src/services/follow-agent-tracker.ts` waits for the call to succeed. `src/services/follow-agent-service.ts` opens the file in a preview tab and keeps the focus where it was.
- At most two files a second (`FOLLOW_INTERVAL_MS` is 500 in `src/services/follow-agent-service.ts`). In a fast series only the newest opens.
- A click or key press in an editor, or switching to another workspace file, pauses it until the next run.
- A read goes to the lines it asked for, a patch to the text it wrote. A file rewritten whole has no single place, so it opens where the editor last had it.

## Keep the computer awake

- Setting `clawAI.keepAwake.enabled` (default `false`, machine scope). The screen may still turn off, and closing the lid may still sleep.
- After 20 seconds of work, `src/services/keep-awake-service.ts` starts one helper from `src/infrastructure/keep-awake-helper.ts`:
  - macOS: `caffeinate -i -w <our process id>`.
  - Linux: `systemd-inhibit --what=idle` around `cat`, which ends when our pipe closes.
  - Windows: a hidden Windows PowerShell that calls `SetThreadExecutionState` and waits for our process.
- Released when the run ends or waits for an approval or an answer, when the setting is turned off, when the window closes, and after 4 hours. If the extension host dies, each helper ends by itself.

## How it fails

- A file that cannot be opened is skipped, with a line in the log.
- No helper, or one that stops by itself: one line in the log, no message, and no new try until the setting changes.
- A remote or browser window cannot reach the user's own computer. It says so when the setting is turned on, and starts nothing.

## Security

- Both settings are read from the user's own settings only, and do nothing in an untrusted workspace.
- The path comes from the model. It must be relative, inside a workspace folder after links are resolved, not a credential file, not binary and at most 1 MB (`MAX_FOLLOWED_FILE_BYTES` in `src/infrastructure/followed-file-guard.ts`). Approved output folders outside the workspace are not followed. A refused call opens nothing.
- The helper's program and arguments are fixed; only our own process id is added. No shell, no project folder as working folder, and a reduced environment.

## Not verified

- Unit tests exist, but they were not re-run for this page, and no helper was started on any system.
- Windows: a policy that blocks `Add-Type` (constrained language mode, application control) makes the helper fail quietly.
- Linux: some desktops may suspend on their own timer and ignore the idle lock.
- Work inside a separate session worktree outside the open folder is not followed.

## Where the code and tests are

- Follow: `src/core/followed-file.ts`, `src/services/follow-agent-tracker.ts`, `src/services/follow-agent-service.ts`, `src/services/features/follow-agent-feature.ts`, `src/infrastructure/followed-file-guard.ts`.
- Keep awake: `src/core/keep-awake.constants.ts`, `src/services/keep-awake-service.ts`, `src/infrastructure/keep-awake-helper.ts`.
- Tests (in `tests/unit/`): `follow-agent-feature.test.ts`, `followed-file.test.ts`, `followed-file-guard.test.ts`, `keep-awake-feature.test.ts`, `keep-awake-helper.test.ts`, `keep-awake-service.test.ts`.
- Lists of all commands and settings: [commands reference](commands-reference.md), [settings reference](settings-reference.md).

## Review when

- A setting or command of these features is added, renamed or changes its default.
- A helper program, the 20 second delay or the 4 hour limit in `src/core/keep-awake.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
