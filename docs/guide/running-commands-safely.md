# Running commands safely

In agent mode, ClawAI can run commands for you: build, test, lint, start a dev
server. This page explains how you stay in charge.

## You approve commands

- In **Ask for Approval** and **Auto Edit** mode, every command asks first. You see
  the exact command and where it will run, and choose **Approve** or **Reject**.
  The card shows the real effect: the full command, the folder, the environment
  variables with their values and every argument, with hidden characters spelled
  out and secrets hidden. If a call cannot be shown honestly, it is not run.
- **Autonomous Scoped** lets routine work through, including ordinary build and
  test commands, but anything that publishes, deletes, touches production or needs
  admin rights still asks or is refused. Use it only in projects you trust.
- **Strict** asks every time, never reuses an earlier yes, and refuses deleting,
  production and admin-level actions outright.
- **Plan** (Approval) and **Plan mode** (Agent) allow no commands at all.
- Files that can run code later (editor tasks, git hooks, CI files, package scripts,
  ClawAI's own settings) ask in every mode. See
  [Protected files](../wiki/features/protected-paths.md).
- Your own hooks can block a call too. See [Extend it](extend-it.md).

See [Chat and the agent](chat-and-agent.md) for the full table.

Every command also runs with limits:

- A time limit and an output size limit.
- Only a short list of environment variables is passed on (such as `PATH`,
  `HOME` and `TEMP`). A token or password set in your own environment is not
  passed to the command.
- It runs in a folder inside your workspace, not somewhere else on disk.
- On Windows, a program is not looked up in the project folder first. A project script
  must be written with its folder (`.\gradlew`, not `gradlew`), as PowerShell already
  requires. This stops a cloned project from running its own program in place of yours.
- A request to skip a repository's git hooks is refused. See
  [Git and pull requests](git-and-pull-requests.md).

The **Open Run Terminal** command (**ClawAI: Open Run Terminal**) opens a ClawAI
terminal where you can follow a run like a build log.

See [Command, shell and process tools](../wiki/features/tool-command-shell-process.md).

## Long commands and background commands

Some commands take a long time or never end, such as a build, a test watcher or a
dev server.

- **Long commands** can report back early. If a command is still running after a
  set wait, the agent gets the output so far and carries on, and checks the command
  again later instead of freezing the conversation.
- **Background commands** start a process and return straight away with a receipt.
  The agent reads the process output later and can stop it when it is done. The
  **Agents and Runs** view lists them with a **Stop** button.

The agent manages only processes it started itself. It does not stop programs that
were already running on your machine.

## Shell scripts

`clawAI.tools.shellEnabled` (off by default, your own user settings only) lets the agent
use pipes, `&&` and redirects. Every script is shown to you first. A built-in check also
refuses scripts that reach outside the workspace, read credentials or download and run
code; it is a safety net and not a sandbox, so read what you approve. Add your own
refusals with `clawAI.tools.shellDeny` (regular expressions).

## Reaching the network or other machines

These tools are off, or limited to what you list, until you set them up in your own
user settings. A project's `settings.json` in its `.vscode` folder cannot turn them on.

- **Web requests** (`clawAI.tools.httpAllowHosts`): servers the agent may call, such as
  `localhost:3000`. Empty means the tool is off. Anything that changes data is always
  asked about. See [http.request tool](../wiki/features/tool-http.md).
- **The agent's browser**: opens your web app in a hidden browser to check what it built.
  Sites it may open without asking go in `clawAI.browserOrigins`; the engine is
  `clawAI.browser.engine` (`chromium` by default, or `chrome`, `msedge`, `firefox`). A
  redirect, a link or a page's own request cannot reach your computer or local network
  on its own. See [browser.page tool](../wiki/features/tool-browser.md).
- **API checks** (`clawAI.tools.contractChecksEnabled`, off by default): checks an API
  against an OpenAPI or Postman file, sending only GET and HEAD to hosts you allow. See
  [workspace.contract tool](../wiki/features/tool-contract.md).
- **Servers over SSH**: a read-only look (uptime, disk, memory, processes, ports,
  containers, service status and logs) at servers you list, with pinned host keys.
  Off by default; every connection asks. See [ssh.read tool](../wiki/features/tool-ssh.md).

## Workspace Trust

VS Code asks whether you trust a folder when you open it. ClawAI follows that
choice:

- **Untrusted folder:** chat and read-only review still work. ClawAI will not
  collect your workspace, change files or run commands, and will not start
  workspace tool servers or plugin hooks.
- **Trusted folder:** all features work, still within your approval level.

If ClawAI says it needs a trusted workspace, use **Workspaces: Manage Workspace
Trust** from the Command Palette. Only trust folders you know are safe: a project
can contain instructions the agent reads.

## The command sandbox

The sandbox is on by default (`auto`). Where your computer has one (Linux with
bubblewrap, macOS, or Docker with an image set), commands run inside it. Where it
has none, such as Windows, commands run with your own permissions, bounded by the
limits above, and every result says it was not sandboxed. You choose with the
`clawAI.commandSandbox.mode` setting:

| Mode         | What it does                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `off`        | No sandbox.                                                                                                               |
| `auto`       | Default. Uses the first available: bubblewrap, then seatbelt, then docker (needs an image). Says "none" if there is none. |
| `bubblewrap` | Linux only, needs bubblewrap installed. Writes are limited to the workspace and temp folders.                             |
| `seatbelt`   | macOS only. Writes are limited to the workspace and temp folders.                                                         |
| `docker`     | Runs in a container with only the workspace mounted. Needs Docker and an image to be set.                                 |

Other sandbox settings:

- `clawAI.commandSandbox.dockerImage`: the container image to use for `docker`.
- `clawAI.commandSandbox.allowNetwork`: off by default, so sandboxed commands
  cannot reach the network. Turn it on only if your build needs it.
- `clawAI.commandSandbox.allowedHosts`: with the network on, the only sites a
  command may reach, such as `registry.npmjs.org` or `*.example.com`. `*` means any
  public site.
- `clawAI.commandSandbox.deniedHosts`: sites a command may never reach, even if they
  are also allowed. A name covers its subdomains.

As soon as either list has an entry, commands can only leave the sandbox through a
local proxy that checks every connection. Addresses on your own computer or network
are always refused. Programs that cannot use a web proxy, such as SSH, have no
network then. If a site was refused, the command result names it. With both lists
empty, turning the network on opens it completely.

Important details:

- If you name a specific sandbox that your computer does not have, commands are
  **refused** rather than run without it. `auto` does not refuse: without a sandbox
  it runs the command with your permissions and each command result reports that.
  ClawAI also shows you a warning once per window, but only if you set the mode
  yourself; with the default you are not warned, because that is simply how your
  computer is.
- Site lists work with bubblewrap and seatbelt. Docker cannot apply them, so a
  container gets no network when a list is set.
- A sandboxed command can change files only in the workspace (including `.git` and
  `.vscode`) and in temp. It cannot read saved logins in known folders, but it can read
  other files you can read. With the network off under bubblewrap, a command can no
  longer reach Docker or other local sockets.
- Network is off inside the sandbox, so `npm install` or `git fetch` fail there. When
  that happens the agent is told the sandbox was the reason and that nothing ran
  outside it, and ClawAI asks you once per window: **Allow network** or **Keep it
  off**. A failed write outside the project, or a sandbox that cannot start, asks
  **Turn the sandbox off** or **Keep it on**. Nothing leaves the sandbox unless you say yes.
- If a sandbox is installed but cannot start (some Linux systems block what bubblewrap
  needs), `auto` notices and runs commands unsandboxed, as before.
- Only your own settings count. A project's `settings.json` in its `.vscode` folder cannot change the mode.
- The sandbox covers the agent's commands and remote runner commands. It does not
  yet cover shell scripts (`clawAI.tools.shellEnabled`) or terminals the agent opens.
- On Windows there is no built-in sandbox. Use `docker` if you want isolation.
- Each command result says which sandbox was used, so you can check.
- In the command line and SDK the sandbox stays opt-in, so existing scripts do not
  change: `--sandbox auto|bubblewrap|seatbelt|docker|off`
  (see [Remote and automation](remote-and-automation.md)).

See [Sandbox, redaction and secret handling](../wiki/features/sandbox-redaction-secrets.md).

## Desktop control

The agent can operate an app inside a separate container with its own virtual screen.
It is released and on by default in your settings, but **it does not work yet**: no desktop
image is published, and a ClawAI admin must also allow it (off by default). This is how
it works once both are in place.

**What it can see and do**

- Only the container it starts: an app running inside it, its windows and their text,
  pictures of that virtual screen, and mouse and keyboard input into it.
- Never your own desktop, your files or the network: the container has no network, no
  folders and no privileges.
- It asks before it starts, again before pictures go to a model provider, and for every
  single action. There is no "always allow".
- It refuses password and payment fields, card numbers, secrets, CAPTCHAs, security
  prompts, system windows, terminals (unless you allow them) and lock or shutdown keys.
- Pictures are blanked where a password or card field is known. A field the app does not
  label cannot be recognised, so do not show secrets in the app.
- Each run stops after 10 minutes, 60 pictures or 200 actions.

**How to stop it**

- Press `Ctrl+Alt+Shift+Escape` (`Cmd+Alt+Shift+Escape` on macOS) while it runs.
- Or run **ClawAI: Stop Desktop Control**, click **Desktop control ON** in the status bar,
  press Stop in the chat, or answer "no" to any question.

Stopping removes the container and cancels the run.

**How to switch it off**

- For yourself: add `"clawAI.desktopUse.enabled": false` to your **user** `settings.json`.
  A project cannot change it.
- For an organization: give the organization policy a tool list without `desktop.screen`.
- For everyone on a ClawAI server: an admin turns `agent.desktopControlAllowed` off.
- Plan mode and an untrusted folder never offer it.

It needs Docker or Podman. The first use downloads the pinned desktop image once one is
published. Until then you can name an image you built yourself in
`clawAI.desktopUse.image`. See [Desktop control](../wiki/features/desktop-screen.md).

## Good habits

- Keep **Ask for Approval** for unfamiliar projects.
- Read the command before approving. If it is not something you would type
  yourself, reject it and say what you want instead.
- Add project rules that limit the agent further, such as forbidding pushes. See
  [Extend it](extend-it.md) and [Privacy and security](privacy-and-security.md).

## Review when

- A sandbox mode, a sandbox setting or an approval rule for commands is added, renamed or changes its default.
- A tool that reaches the network or another machine is added or changes its setting.
- The list of environment variables a command receives changes.

Last verified: 2026-12-24 against version 1.148.0.
