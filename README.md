# ClawAI Coding Agent for VS Code

**Every AI, one workspace — right inside VS Code.**

ClawAI Coding Agent puts a chat and a coding agent in your editor. Ask a
question, fix a bug, write tests, or hand over a bigger task. It reads your
project, proposes changes, and by default waits for your OK before it touches a
file. You choose how much it may do without asking.

It connects to your ClawAI account, so you can use many AI models from one
place: hosted models, or models running on your own machine.

This version adds a list of everything ClawAI does ("What Can I Do Here?"),
connections to more than 200 platforms (some need an app or token you create
first), ways to see and undo what the agent changed, and a set of opt-in
helpers (a second model that approves routine actions, CI watch, pull request
review) that are off until you turn them on. The details are in
[CHANGELOG.md](CHANGELOG.md).

Version 1.195.0 delivers no leftover file on the server after Stop during an upload, and a command line and SDK that no longer pass the live answer preview to scripts.

Version 1.189.0 delivered tables, quotes, links, charts, sources and file cards in answers, a Model effort choice, and attachments up to 50 MiB each.

Version 1.183.0 delivers an automatic, announced move from a retired model to its successor.

Version 1.182.0 delivers a choice of judge in Compare + Judge, and a clear reason when there is no ranking.

Version 1.181.0 delivers correct inline code with backticks, and no false "Disconnected" on a loading chat tab.

Version 1.180.0 delivers a security update to a development package.

Version 1.179.0 delivers one server choice at sign-in, a searchable model list and restyled result and approval cards.

Version 1.178.0 delivers automatic web research and file and media creation, with a question before any paid media.

Version 1.169.0 delivers one updating row per tool call in the chat timeline.

Version 1.168.0 delivers a Stop button that always ends the run, even when the run is stuck.

Version 1.167.0 delivers automatic continuation in the chat panel: a task that uses up its step allowance carries on by itself instead of failing.
commands, use git, and drive a browser, all with your approval, and it keeps
working with the classic chat-and-review flow if a newer feature is not
available on your ClawAI server. The approval choices now mean what they say
(Strict asks every time, Plan can still read your workspace), the chat box
remembers Run, Context and Web research, and in Plan mode the agent answers
that it cannot write instead of stopping with an error. Compare and
Compare + Judge now show one card per model as each model starts and fill it
while it writes, then show the judge's verdict with a winner, ranks and scores
the moment it is ready. Scheduled tasks can now follow a calendar
(for example weekdays at 9:00), and commands sent to a runner machine run with
your sandbox setting and without your editor's private environment. The
command-line agent can now be set up like the chat box (effort, what it is
shown first, which web tools it may use, and how much it may do without
asking), and the agent can read several pages of one website.

## Why use it

- **You stay in control.** You see every change as a diff before it is applied,
  and you can undo it.
- **Pick your model, or let ClawAI pick.** Use automatic routing, or choose a
  cloud or local model yourself.
- **Safe by default.** Secret files are never read, commands are limited, and
  approvals are on until you say otherwise.
- **Works with your project.** It understands your files, selection, git state,
  and your own project rules.
- **Private.** Sign-in happens in your browser. A zero-retention mode keeps
  run history in memory and asks the server not to keep your content.
- **Your language.** The interface comes in 13 languages, including right-to-left
  Arabic and Persian.

## What you can do

### Chat and agent

- Chat in the ClawAI panel, in an editor tab, or with `@clawai` in VS Code Chat.
- Keep several chats open at once, and run two at the same time with different
  models.
- Choose **Auto** (the agent acts, with your approvals) or **Plan mode**
  (read-only: it thinks and suggests, but changes nothing).
- Compare two to five models on the same question, then ask a judge model to
  pick the best answer.
- Ask about a selection, the current file, or your whole workspace. Type
  `src/app.ts:10-40` in a message to pull in exactly those lines.
- Ask a quick side question without derailing the main task.
- Choose how answers are written: default, concise, explanatory, or learning.

### Not sure where to start?

- Run **ClawAI: What Can I Do Here?** (or open the "More actions" menu of the
  ClawAI chat). It lists what ClawAI does in eight groups: Ask, Change, Review,
  Undo, Connect, Create, Automate and Settings, and runs the one you pick.

### Files and code changes

- Generate code, fix a selection, review code, write tests, write docs, make a
  plan, or audit the whole workspace.
- Review changes as a normal VS Code diff before anything is written.
- Undo your last ClawAI edits, step by step.
- Create checkpoints and restore them later, or rewind a conversation to an
  earlier point.
- "Explain", "Generate tests" and "Document" are offered as quick fixes
  (code actions) on any file. CodeLens above the first line of a file is off
  by default (`clawAI.codeLensEnabled`).

### Running commands safely

- The agent can run development commands (tests, builds, linters) in a visible
  VS Code terminal that you can cancel.
- Commands are checked first. Dangerous or unknown ones are refused or need
  your approval.
- Optional sandbox: run commands inside your operating system's sandbox or a
  Docker container, with network access off unless you turn it on.
- The agent can open pages in a browser to check your web app, and you can
  attach what it saw to your chat.

### Approvals and permission modes

Pick the **Approval** level under **More settings** in the chat box:

- **Plan:** read-only. Anything that changes something is refused.
- **Ask for Approval:** the default. You approve each change and command.
- **Accept edits** (formerly Auto Edit): routine file edits go through. Commands, deletes, writes that
  no run asked for (specs, diagrams, debug cleanup) and riskier actions still
  ask.
- **Auto** (formerly Autonomous Scoped, same limits): routine edits and commands inside the workspace go
  through. Committing, pushing, deleting and MCP calls still ask. Writing
  outside the workspace is refused in every level, never offered for approval.
- **Strict:** asks like Ask for Approval, and refuses deleting, production and
  admin-level actions.
- **Bypass permissions:** runs everything without asking (except before making a
  paid image, recording or video, and before deleting (removing packages with a package
  manager counts), administrator-level actions and
  production actions, including a production database write), protected files
  included. It warns once when you switch it on, shows a badge in the header while it is on,
  and is not available under an organization limit.

No level skips Workspace Trust or secret-file protection, and you can always
cancel. On an approval card, **Always allow in this workspace** remembers your
choice for that trusted workspace.

A repository's settings files can only make the approval level stricter. Your choice is kept on your computer.

### Read-only servers and API contract checks (off by default)

- **Look at a server over SSH:** list it in `~/.clawai/ssh-hosts.json` with its pinned host key. The agent can read uptime,
  disk, memory, processes, ports, containers and the status and logs of units you name. It cannot type its own commands, and
  every connection asks. Only an unencrypted key file works; use a restricted account made for this.
- **Check an API against its contract:** turn on `clawAI.tools.contractChecksEnabled` and list the host in
  `clawAI.tools.httpAllowHosts`. It reads an OpenAPI 3 or Postman v2 JSON file and sends only GET and HEAD.

Both are in the editor only, and neither has been tried against a live server yet. Setup:
[folder spec](docs/CLAWAI_FOLDER_SPEC.md).

### Sessions, history and resume

- Your conversations are saved. Reopen, rename, archive, group, or restore
  them, and open one in a new window.
- Search your run history, export a transcript, and see a session recap.
- Resume a conversation that started somewhere else, such as the ClawAI web app.
- Long chats can be summarized (compacted) so they can keep going.
- See how much you have used with **ClawAI: Show Usage**. It shows the same numbers
  as the ClawAI web billing page: tokens today, this week and this month, your
  connector credit and your free requests. The status bar tooltip and the model
  panel show them too, and they refresh after each run and when you come back to
  VS Code.

### One meter with the web app

The extension, the command line and the web app use **one allowance**. Tokens,
daily messages, credit and free requests used in one are used in all of them.

- When something runs out, ClawAI says which limit it is and when it comes back,
  with a button to **upgrade your plan** or **add credit** (the web billing page).
  When the problem is on our side (for example a model with no price yet), no
  purchase is offered.
- In the terminal, `clawai --usage` prints the same numbers.

### Attachments: images, PDF and voice

- The agent can read audio and video files in your project (mp3, mp4, wav and more) as a transcript, in the panel and in headless and SDK runs. This is billed to your credit and capped at 15 MB.
- Paste, drop, or pick screenshots, images, videos, documents, PDFs, and source
  files into the message box.
- Attach terminal output with one command.
- Dictate your message by voice in the composer. If your setup does not allow
  it, ClawAI tells you how to use your system's dictation instead.
- Files whose names look like secrets (such as `.env` or `id_rsa`) are refused.

### Git and pull requests

- The agent can look at your git changes, make commits, and help prepare pull
  requests when you allow git.
- Post a code review comment to GitHub or GitLab straight from VS Code.
- Optional Slack notifications about your runs.

### Plugins, MCP and skills

- Add tools with **MCP servers** (local or remote) in your settings.
- Browse, install, enable, and disable **plugins** from plugin marketplaces.
- Teach ClawAI your project with **skills**, rules, and named sub-agents kept in
  a `.clawai` folder. Create it with **ClawAI: Set Up Project Rules (.clawai)**. A file `.clawai/agents/<name>.md`
  defines a sub-agent that can only have fewer tools than the task that names it.
- Run your own commands at set points in a run with hooks (user settings only; project hooks are ignored).

### Workflows and scheduled tasks

- Run saved workflows from the Command Palette.
- Manage scheduled tasks and cloud routines that run on their own.
- Run a remote job on demand.

### Remote and command-line use

- Start a cloud coding session, or register your machine as a runner.
- Pair the editor with your phone from a QR code, then run jobs you created for
  the paired device.
- Let ClawAI send commands to this editor after you confirm each one.
- A command-line runner (`clawai -p "your task"`) is included in the extension
  (`dist/headless.mjs`) for scripts and CI. It needs Node.js 22.13 or newer and
  a ClawAI credential in environment variables.
- Some of these need a ClawAI backend that supports them, or a second machine.
  See [Remote and automation](docs/guide/remote-and-automation.md).

### Let the agent test and ship for you

The command-line agent (`clawai -p "your task"`, also available as a code library) can do more than edit files. It can run
your tests, start your app, click through it in a real browser, call your API, split a big job between helpers, then commit and
push. These are command-line options, not editor settings, and **every one of them is off until you turn it on**.

By default the agent can only read your project and look at git. Turn on what the job needs, and nothing more:

- **Run programs and tests:** `--allow-tools read,write,command`
- **Commit and push:** add `git-write`
- **Check your website in a real browser:** `--browser-allow-host localhost:3000`
- **Check your API:** `--http-allow-host localhost:3000` (add `http-write` to let it send changes)
- **Keep a server running while it works:** comes with `command`
- **Look at a screenshot:** `--vision`
- **Follow a plan it cannot skip:** `--plan-file plan.json --require-plan`
- **Let helpers work in parallel:** `--allow-tools agents` (only for big jobs with separate parts)
- **Run shell scripts:** `--allow-tools shell --allow-shell --permission-mode ask` (off unless you give all three)

Safety, in plain words:

- The shell is off. Nothing can run a free-form script unless you switch it on and approve each script.
- The browser and the API tool can only reach websites you name. Local and private addresses are blocked unless you list them.
- Your approval level decides what is asked. With no terminal to ask on (for example in CI), anything that needs approval is
  refused, never assumed.
- You can fence where it may write (`--write-scope`), and define what "done" means with checks that run real commands
  (`--done-check`) instead of trusting the agent's word.
- Passwords, tokens and keys are hidden from the agent and from its logs.

Every tool, with its limits and what is asked in each approval level, is in [docs/TOOLS.md](docs/TOOLS.md). Common questions are
in [docs/FAQ-AGENT-TOOLS.md](docs/FAQ-AGENT-TOOLS.md); all options are in [docs/HEADLESS.md](docs/HEADLESS.md).

### Connect your tools

- **Connect a Platform** lets you pick from more than 200 ready-made entries
  (GitHub, Jira, Notion, Sentry, AWS and more). ClawAI shows the exact address
  or command, who publishes it and how you sign in before anything is saved. A
  platform is "added" first and works after you sign in or save a token; every
  use still asks.
- Some entries need an app or a token you create first; the list marks them
  "Needs your own app". We checked the addresses against each vendor's pages,
  not a full sign-in for every entry, and the list says "Not tested yet" for
  them. Tell us when one fails. Product names belong to their owners; ClawAI is
  not affiliated with or endorsed by them.

### See, review and undo what the agent did

- **Show What ClawAI Changed** lists every file the agent edited with its file
  tools in one tab, most important first, and undoes one file or all of them.
  Files changed by a command (a formatter, a build) may not be listed.
- **Find Problems in My Git Changes** checks your uncommitted work or branch
  before you push. It shows the size and the cost class first and you can
  cancel; it uses your plan allowance.
- **Undo ClawAI's Last Edit (One Step)**, **Restore a Saved Checkpoint…** and
  **Go Back to an Earlier Message…** are the other three ways back.
- When ClawAI shows an edit plan for approval you can accept or reject each
  change. File edits made step by step in an agent run are still approved one
  call at a time.
- Approval cards show the real effect of a command, request, database
  statement or commit. Files that can run code later (editor tasks, git hooks,
  CI files, package scripts, ClawAI's own settings) ask in every mode.

### Make files, diagrams and media

- **Save Answer or Selection as PDF, Word, Excel…** makes a real file in your
  workspace. The agent can do it too once you turn on
  `clawAI.tools.createFilesEnabled`; you are asked before every file.
- Diagram files for draw.io, Excalidraw, Mermaid, PlantUML, Graphviz, D2, SVG
  and Structurizr are made on your computer. "Draw a Diagram" sends file names
  or text to the model you chose; only making the file is local.
- Images, audio clips and short videos can be created with a model of your
  account (`clawAI.tools.mediaCreationEnabled`, off by default). Each file uses
  your plan and asks first.

### Off by default: helpers that spend allowance or send data

- Let another model approve routine actions (deletes, pushes and protected
  files still come to you), ask other models for a second opinion on your git
  changes, watch CI and fix failures, and check pull requests that wait for
  you. Each uses your plan allowance and says so before you turn it on.
- Ask from a code comment, suggested next message, tab completion
  (experimental), following the agent in the editor, keeping the computer awake
  and failure reports are off until you switch them on.

### Privacy and zero-retention

- You sign in through your browser. The extension never sees your password.
- Tokens are kept in VS Code's secure storage, never in settings or files.
- Turn on **Zero data retention** to keep run history in memory only, ask the
  server not to keep your content, and block uploads, sharing, and file and
  media creation. It works only in the editor, not in the command line or SDK.
- Nothing about failed runs is sent unless you turn on failure reports and agree
  to the list of what is sent. Run traces go only to an address you set
  yourself.
- **Online status.** While you are signed in and VS Code is open (even in the
  background), the extension tells ClawAI once a minute that you are online, so
  the web app shows it. The message is empty: **nothing about your project, your
  files, your code or your prompts is sent with it.** It stops when you sign out
  or close VS Code, and several windows send only one. The command line does this
  only while a run you started at a terminal is going; scripts, CI and scheduled
  jobs never do.

## Documentation and wiki

- **User guide:** [`docs/guide/`](docs/guide/README.md): getting started, chat and agent, files, commands, git, settings and
  troubleshooting, one page each.
- **Wiki:** [`docs/wiki/index.md`](docs/wiki/index.md), mirrored to the repository's GitHub wiki. One page per feature
  area in [`docs/wiki/features/`](docs/wiki/features/README.md): business and product why, how it works, decisions,
  dated history, tests and evidence. What was promised and what state it is in:
  [requirements](docs/wiki/requirements/README.md); the story so far: [timeline](docs/wiki/history/timeline.md).
- **Product and plans:** [`docs/PRODUCT.md`](docs/PRODUCT.md), [`docs/ROADMAP.md`](docs/ROADMAP.md),
  [decisions (ADRs)](docs/adr/README.md).
- **Engineering:** `docs/ARCHITECTURE.md`, `docs/TOOLS.md`, `docs/HEADLESS.md`, `docs/SECURITY.md`, `docs/RULES.md`.
  To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md) first.
- **For agents:** `AGENTS.md` (router), `CLAUDE.md`, `skills/` (Akinator always on), `context/`, `memory/`.

## System requirements

- VS Code 1.106 or newer.
- A ClawAI account. New installs connect to **Cloud** (`https://claw-ai.co`), the
  hosted platform, by default. Developers can switch to **Local**
  (`https://claw.local`) or **Custom** in settings or on the connection screen.
- A trusted workspace to let ClawAI change files. In an untrusted workspace,
  chat and read-only review still work.
- Optional: Docker, if you want commands to run in a container.

## Quick start

1. **Install** ClawAI Coding Agent from the VS Code Marketplace.
2. **Open the claw icon** in the Activity Bar, or press `Ctrl+Shift+A`
   (`Cmd+Shift+A` on macOS).
3. **Pick a server** on the connection screen: Local, Cloud, or Custom.
4. **Choose Connect to ClawAI.** Your browser opens. Sign in and approve VS
   Code. You never type a password into the extension.
5. **Ask something.** Try "explain this file", or select some code and press
   `Ctrl+Shift+Enter`. Keep **Automatic routing** on, or pick a model.

New here? The [getting started guide](docs/guide/getting-started.md) walks through the first chat, the first change and
the approval choices.

## Commands and shortcuts

Open the Command Palette (`Ctrl+Shift+P`) and type `ClawAI`.

| Command                                    | Shortcut (Windows/Linux)       | macOS shortcut                |
| ------------------------------------------ | ------------------------------ | ----------------------------- |
| ClawAI: New Chat                           | `Ctrl+Shift+A`                 | `Cmd+Shift+A`                 |
| ClawAI: Ask About Selection                | `Ctrl+Shift+Enter` (selection) | `Cmd+Shift+Enter` (selection) |
| ClawAI: Select Model                       | `Ctrl+Alt+M`                   | `Cmd+Alt+M`                   |
| ClawAI: Review Selected Code               | `Ctrl+Alt+R`                   | `Cmd+Alt+R`                   |
| ClawAI: Generate Tests                     | `Ctrl+Alt+U`                   | `Cmd+Alt+U`                   |
| ClawAI: Fix Selected Code                  | `Ctrl+Alt+X` (selection)       | `Cmd+Alt+X` (selection)       |
| ClawAI: Cancel Active Request              | `Ctrl+Alt+Escape`              | `Cmd+Alt+Escape`              |
| ClawAI: Undo ClawAI's Last Edit (One Step) | `Ctrl+Alt+Z`                   | `Cmd+Alt+Z`                   |
| ClawAI: Search Run History                 | `Ctrl+Alt+H`                   | `Cmd+Alt+H`                   |
| ClawAI: Reopen Closed Chat                 | `Ctrl+Alt+T`                   | `Cmd+Alt+T`                   |
| ClawAI: Toggle Focus View                  | `Ctrl+Alt+F`                   | `Cmd+Alt+F`                   |
| ClawAI: Compare Models                     | none                           | none                          |
| ClawAI: Generate Plan                      | none                           | none                          |
| ClawAI: Audit Workspace                    | none                           | none                          |
| ClawAI: Set Up Project Rules (.clawai)     | none                           | none                          |
| ClawAI: What Can I Do Here?                | none                           | none                          |
| ClawAI: Connect a Platform                 | none                           | none                          |
| ClawAI: Show What ClawAI Changed           | none                           | none                          |
| ClawAI: Find Problems in My Git Changes    | none                           | none                          |
| ClawAI: Create Checkpoint                  | none                           | none                          |
| ClawAI: Manage Plugins                     | none                           | none                          |
| ClawAI: Manage Scheduled Tasks             | none                           | none                          |
| ClawAI: Show Usage                         | none                           | none                          |
| ClawAI: Show Logs                          | none                           | none                          |

Keyboard shortcuts marked "(selection)" work while text is selected in the
editor. Review Selected Code and Generate Tests work while an editor has focus. You can also right-click a selection to ask, fix, or review it.

## Settings that matter

Open Settings and search for `clawAI`.

| Setting                                      | What it does                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `clawAI.backendEnvironment`                  | Local, Cloud, or Custom server. Use `clawAI.backendCustomUrl` for a custom.                                          |
| `clawAI.permissionMode`                      | How much ClawAI must ask before it acts.                                                                             |
| `clawAI.agentMode`                           | Automatic execution, or read-only planning.                                                                          |
| `clawAI.routingMode`                         | Automatic model choice, or a strategy such as local-only or cost saver.                                              |
| `clawAI.effortMode`                          | Run size: how much work a single run may do, from low to ultra (up to 100 model turns and 250 tool calls).           |
| `clawAI.modelEffort`                         | Model effort: how hard the model thinks, Instant to Max. Nothing is sent until you pick; higher costs more.          |
| `clawAI.zeroDataRetention`                   | Keep run history in memory only and ask the server not to keep content.                                              |
| `clawAI.commandSandbox.mode`                 | Run agent commands in an OS sandbox or Docker.                                                                       |
| `clawAI.tools.contractChecksEnabled`         | Let the agent check an API against a contract file. Off by default.                                                  |
| `clawAI.exclude`                             | Files ClawAI's own file tools must never open, search, list, change or send. A terminal command can still read them. |
| `clawAI.maxContextFiles` / `maxContextBytes` | How much of your project goes into one request.                                                                      |
| `clawAI.autosave`                            | Save your unsaved files before a reviewed edit.                                                                      |
| `clawAI.loadKnowledge`                       | Start each agent run with a summary of `CLAUDE.md` or `AGENTS.md`.                                                   |
| `clawAI.outputStyle`                         | How answers are written.                                                                                             |
| `clawAI.codeLensEnabled`                     | Show "Explain", "Generate tests" and "Document" above every file. Off by default.                                    |

Secrets such as tokens and API keys are never settings.

## FAQ and troubleshooting

**I can't connect.**
Check the server address on the connection screen. Cloud (the default) is
`https://claw-ai.co` and Local is `https://claw.local`. Non-local servers
must use `https://`. Run **ClawAI: Show Logs** for details.

**The browser opens but VS Code stays signed out.**
Approve the request in the browser tab, then return to VS Code. If it
still fails, run **ClawAI: Log Out**, then connect again.

**ClawAI will not edit my files.**
Trust the workspace (VS Code shows a banner or use **Workspaces: Manage
Workspace Trust**). In an untrusted workspace ClawAI only chats and reviews.

**A command was refused.**
Commands are checked for safety. Approve it when asked, or check that you are
in the right permission mode. Secret files and paths outside your workspace are
always blocked.

**I don't see any models.**
Run **ClawAI: Refresh Models**. Your account decides which models you can use.

**How do I undo what the agent did?**
Run **ClawAI: Undo ClawAI's Last Edit (One Step)** (`Ctrl+Alt+Z`), or restore a checkpoint.

## See it in action

These pictures use made-up sample data. Each one also comes in a light version
in the same folder.

![A chat where the agent fixed a bug and lists the changed files](docs/images/chat-agent-changes-dark.png)
![An approval request that shows what will change before anything is written](docs/images/approval-request-dark.png)
![The model picker with the current model and how it was chosen](docs/images/model-picker-dark.png)
![Attachments you can reorder, with the voice button](docs/images/attachments-voice-dark.png)
![A plan and findings in Plan mode, with nothing changed yet](docs/images/plan-and-findings-dark.png)
![Two runs working at the same time](docs/images/parallel-runs-dark.png)

## Help and links

- Report a problem or ask a question: use **ClawAI: Send Feedback**, or open an
  issue on [GitHub](https://github.com/ihabkhaled/ClawAI-Coding-Agent/issues).
- What changed: [CHANGELOG](CHANGELOG.md).
- Security and privacy: [docs/SECURITY.md](docs/SECURITY.md). To report a vulnerability, follow [SECURITY.md](SECURITY.md).
- Project rules and skills: [the `.clawai` folder guide](docs/CLAWAI_FOLDER_SPEC.md).
- Technical details for developers: [ARCHITECTURE](docs/ARCHITECTURE.md).

## License

© 2026 ClawAI ([claw-ai.co](https://claw-ai.co)). All rights reserved.

ClawAI Coding Agent is source-available. You may download, use, change and host
it free of charge; you may not sell it, and the copyright notice must stay
visible. The [licence](LICENSE) is the Apache License 2.0 with the Commons
Clause and a copyright notice condition. Versions up to 1.144.0 stay under the
MIT License. Third-party packages keep their own licences ([NOTICE](NOTICE)).
