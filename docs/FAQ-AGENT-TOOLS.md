# FAQ: the agent tools

Short answers for people and for other agents. The tool list is in [TOOLS.md](TOOLS.md), the flags in
[HEADLESS.md](HEADLESS.md), step-by-step recipes in `skills/`. Commands here are checked against the real argument parser by
`tests/unit/docs-index.test.ts`, so the `sh` blocks hold `clawai -p` commands only; the subcommands (`clawai chat`, `clawai import`,
`clawai orchestrate`) are in answer 20.

## 1. The agent says it cannot run my tests. Why?

A run starts with `read` and `git` only. Running a program needs the `command` grant, and the program must be allowed (default
`node`, `npm`, `npx`):

```sh
clawai -p "Run the tests and fix what fails" --allow-tools read,write,command --allow-command pytest
```

## 2. Why is there no shell, even with `--allow-tools shell`?

The shell is off unless BOTH switches are given, and a permission mode must be set because every script is asked about:
`--allow-tools shell` plus `--allow-shell` plus `--permission-mode`. Either switch alone is exit 2. With no terminal to ask,
every script is denied.

## 3. The browser says a host is "a private or local host". What do I do?

Local, private and reserved hosts (`localhost`, `127.0.0.1`, `10.x`, `*.local`, `*.lan`, single-label names; the full list is in
[SECURITY](SECURITY.md#which-addresses-count-as-inside)) are refused unless you list them. Cloud metadata endpoints never open. The
message names the flag:

```sh
clawai -p "Open the home page and report the title" --allow-tools read,browser --browser-allow-host localhost:3000
```

`--browser-allow-host` also grants `browser` when you give no `--allow-tools` at all.

## 4. The browser tool says Playwright "is not installed here".

Run `npm install playwright-core` and `npx playwright-core install chromium`, or point `CLAW_BROWSER_PATH` at an existing Chrome
or Chromium. `playwright-core` is loaded on the first `open`, never bundled.

## 5. `http.request` says "is not an allowed host". Why?

The tool only reaches hosts you list with `--http-allow-host`. A rule without a port means ports 80 and 443 only, so a dev server
needs `localhost:3000`. `*.example.com` matches subdomains only; a bare `*` is refused. Link-local and cloud-metadata addresses are
never reachable, even when listed. With no `--http-allow-host` the tool does not exist.

## 6. How does the agent log in to my API without seeing the token?

On the login call it passes `save {"tok": "accessToken"}` (a path into the JSON response), then sends the header
`Authorization: "Bearer {{tok}}"`. The value is kept for the run, sent only to the origin that issued it, and scrubbed from every
later result. Authorization, Cookie and token-shaped strings always show as `[REDACTED]`.

## 7. My pipeline exits 4. What was refused?

A tool call was denied: by policy, by `--disallowed-tools`, by `plan` mode, or because an approval was needed and nobody could
give it. With no terminal every approval is denied, never assumed. Look for `tool.denied` events in
`--output-format stream-json`, then widen the grants on purpose, or drop `--permission-mode` and name `--allow-tools`.

## 8. The run ends with exit 2 and "No tool is left for the agent".

`--allowed-tools` and `--disallowed-tools` together removed every tool. Deny wins over allow, and a bare tool name such as
`workspace.file` matches all of its operations. Nothing was sent to the server.

## 9. How much does turning a tool on cost?

Every offered tool definition is sent on every turn. Sizes are in the table in [TOOLS.md](TOOLS.md#what-each-tool-costs), roughly
190 to 550 tokens each; the default tools (files, git, notes) are about 4,500 characters in all, and every category together about
16,300 ([HEADLESS](HEADLESS.md#tool-catalog-size) has the table and the command that measures it). Hence the rule: grant what the
task needs and nothing more. `agent.team` is one of the largest and, on small tasks, was slower and used about five times the tokens.

## 10. How do I keep the agent out of files it should not touch?

Use `--write-scope` and `--write-deny`:

```sh
clawai -p "Add the widget module" --allow-tools read,write,command,git,git-write --write-scope "src/widget/**,tests/widget/**" --write-deny "**/*.env"
```

File and git changes outside the scope are refused with the allowed globs in the message; command changes outside it are
reverted afterwards and reported. It is a guard on the built-in tools, not a sandbox. Reads are never restricted.

## 11. The run ended "STUCK". What happened?

The same tool call with the same arguments was made 8 times with nothing changing. The 3rd and 4th are not run (the model is told
to take the next step), the 5th and later get a stronger note, the 8th ends the run: outcome `failed`, exit 1,
`result.stuck`. With `--auto-continue` a new run starts with a prompt that says what it got stuck on. Give exact paths in the task.

## 12. Exit 5 means what, and what do I raise?

A budget ran out: `--max-turns`, `--max-tool-calls` or `--max-duration` (the last two are totals over all continuations). A run
that uses exactly its whole tool-call allowance is also `exhausted`. Raise the limit you hit, or continue the thread:

```sh
clawai -p "Carry on and finish the remaining steps" --continue --max-duration 3600
```

## 13. What does `process.watch output` return when I give no cursor?

The LATEST lines (`maxChars` 8,000 by default, 32,000 at most), not the beginning. `sinceCursor: 0` shows the start (head and end,
the middle counted). Pass back `nextCursor` to read only what is new. `wait` with `untilMatch` also finds a line that was printed
before the wait.

## 14. Can the agent look at screenshots?

Yes, through `vision.describe {path, question}` on an image file in the workspace (png, jpeg or webp up to 8 MB), answered by a
vision model in a separate thread. Offer it with `--vision`, `--vision-model` or `--image`. Attaching an image to the first
prompt with `--image` currently loses the attachment on the server (an `images.not-delivered` event says so); a file in the
workspace is not affected.

Office files: `workspace.file read` also reads PDF, DOCX, XLSX, PPTX and RTF through the ClawAI backend (5 MB cap; a PDF range via `startLine`/`endLine`). Reading an image says what it is; use `vision.describe` for a png, jpeg or webp.

Audio and video: `workspace.file read` transcribes mp3, m4a, wav, ogg, flac, aac, webm, mp4, mov and mkv through the backend's billed `POST /files/transcribe-text`. You get the transcript only. The result says "billed to your credit"; a 402 stops with a clear message; a file over 15 MB is refused first (the backend caps audio at 12 MB and video at the shorter of your plan limit and 30 minutes). It is never retried, so it cannot bill twice; the one exception is a busy answer (429 `TRANSCRIBE_READ_BUSY`), which bills nothing and is waited out up to 2 more times. The panel's agent reads media the same way.

Pull requests: add `--pull-requests` (SDK `pullRequests: true`) and `workspace.pr` can view, review and merge an existing GitHub pull request through `gh`. Review and merge always ask; merge refuses a draft, a conflict or failing checks and never uses `--admin`, `--auto` or `--delete-branch`. Tested with a fake `gh` only, never against a real GitHub pull request. See [HEADLESS](HEADLESS.md#the-pull-request-tool). It can also read GitHub Actions runs and the logs of failed steps (`runs`, `jobs`, `logs`); it cannot re-run them.

## 15. What does the agent remember between runs, and what must I never rely on?

Working notes (`workspace.notes`) and the task plan are saved outside the workspace (`CLAW_STATE_DIR`, default `~/.clawai`) per
workspace and thread, and come back with `--resume <threadId>` or `--continue`. Your account's personal memories are off for a
new thread unless you pass `--use-memory`. Never rely on the agent's own statement that it is done: use `--done-check`,
`--done-check-gates` or a `--plan-file` with checks, which run real commands and read their exit codes.

## 16. Git was refused: "this untrusted workspace's git config sets ..."

The repository's own config names a program git would run. In the editor, trust the workspace if you trust it. Headless
runs are always untrusted: remove the named key from the repository config. git older than 2.26 cannot be checked and is
refused.

## 17. Why did my approval mode change after updating?

A workspace's `<workspace>/.vscode/settings.json` can now only make the mode stricter. Remove `clawAI.permissionMode` there, then choose again in the
mode selector beside Send.

## 18. Why was my process or MCP call refused with `APPROVAL_NOT_SHOWABLE`?

The card could not show all of it. Shorten the call, or pass long or secret values in a file.

## 19. Can the agent use SSH or check an API contract from the command line?

Yes, both are off by default. Use `--ssh-read` with `--permission-mode`, or `--contract-checks` with `--http-allow-host`.
See [the SSH and contract tools](HEADLESS.md#the-ssh-and-contract-tools).

## 20. How do I run a plan, keep a chat going in the terminal, or copy what another agent left in my project?

Three subcommands, each with its own flags ([the table](HEADLESS.md#subcommands-and-their-flags)):

- `clawai orchestrate --plan <file>` runs a plan file: stages, each agent with its own files, budget and checks. Add `--dry-run` first: it
  validates the plan and prints the order, needs no sign-in and starts nothing. See [ORCHESTRATION.md](ORCHESTRATION.md).
- `clawai chat` keeps one conversation going in a terminal (it refuses to start in a pipe), and asks before every write or command
  unless you pick another `--permission-mode`. See [the chat](HEADLESS.md#the-chat).
- `clawai import` lists what Claude Code or Gemini CLI left in the project and writes nothing until you add `--apply`; `--undo` takes it back.
  See [import](HEADLESS.md#import-settings-from-other-agents).

## Review when

- A tool, a flag or a default limit named in an answer changes, or an answer is added for a new tool.
- The sizes in answer 9 move (run `node scripts/tool-catalog-size.mjs`).

Last verified: 2026-12-24 against version 1.148.0.
