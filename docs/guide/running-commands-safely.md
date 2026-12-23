# Running commands safely

In agent mode, ClawAI can run commands for you: build, test, lint, start a dev
server. This page explains how you stay in charge.

## You approve commands

- In **Ask for Approval** and **Auto Edit** mode, every command asks first. You see
  the exact command and where it will run, and choose **Approve** or **Reject**.
- **Autonomous Scoped** lets routine work through, including ordinary build and
  test commands, but anything that publishes, deletes, touches production or needs
  admin rights still asks or is refused. Use it only in projects you trust.
- **Strict** refuses deleting, production and admin-level actions outright.
- **Plan** (Approval) and **Plan mode** (Agent) allow no commands at all.

See [Chat and the agent](chat-and-agent.md) for the full table.

Every command also runs with limits:

- A time limit and an output size limit.
- Only a short list of environment variables is passed on (such as `PATH`,
  `HOME` and `TEMP`). A token or password set in your own environment is not
  passed to the command.
- It runs in a folder inside your workspace, not somewhere else on disk.

The **Open Run Terminal** command (**ClawAI: Open Run Terminal**) opens a ClawAI
terminal where you can follow a run like a build log.

## Long commands and background commands

Some commands take a long time or never end, such as a build, a test watcher or a
dev server.

- **Long commands** can report back early. If a command is still running after a
  set wait, the agent gets the output so far and carries on, and checks the command
  again later instead of freezing the conversation.
- **Background commands** start a process and return straight away with a receipt.
  The agent reads the process output later and can stop it when it is done.

The agent manages only processes it started itself. It does not stop programs that
were already running on your machine.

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

## The optional sandbox

By default commands run with your own permissions, bounded by the limits above.
For stronger isolation, turn on the sandbox with the `clawAI.commandSandbox.mode`
setting:

| Mode         | What it does                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `off`        | Default. No sandbox.                                                                                             |
| `auto`       | Uses the first available: bubblewrap, then seatbelt, then docker (needs an image). Says "none" if there is none. |
| `bubblewrap` | Linux only, needs bubblewrap installed. Writes are limited to the workspace and temp folders.                    |
| `seatbelt`   | macOS only. Writes are limited to the workspace and temp folders.                                                |
| `docker`     | Runs in a container with only the workspace mounted. Needs Docker and an image to be set.                        |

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
  it runs the command with your permissions, each command result reports that, and
  ClawAI shows you a warning once per window.
- Site lists work with bubblewrap and seatbelt. Docker cannot apply them, so a
  container gets no network when a list is set.
- On a new installation on Linux or macOS, ClawAI offers once to turn the sandbox
  on. If you already use ClawAI, nothing changes unless you change it.
- The sandbox covers the agent's commands and remote runner commands. It does not
  yet cover shell scripts (`clawAI.tools.shellEnabled`) or terminals the agent opens.
- On Windows there is no built-in sandbox. Use `docker` if you want isolation.
- Each command result says which sandbox was used, so you can check.

## Good habits

- Keep **Ask for Approval** for unfamiliar projects.
- Read the command before approving. If it is not something you would type
  yourself, reject it and say what you want instead.
- Add project rules that limit the agent further, such as forbidding pushes. See
  [Extend it](extend-it.md) and [Privacy and security](privacy-and-security.md).

## Verified against

ClawAI Coding Agent 1.84.0 (package.json, package.nls.json and the source).
