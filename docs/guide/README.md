# ClawAI Coding Agent user guide

ClawAI Coding Agent puts your ClawAI workspace inside VS Code. You chat with
models, let an agent read and change your code, and stay in control: you choose
how much it may do without asking, and the risky things always ask.

This guide is for people who installed the extension from the Marketplace. It
explains what you can do and how, in plain language.

## Start here

| If you want to...                                                    | Read                                                  |
| -------------------------------------------------------------------- | ----------------------------------------------------- |
| Install, sign in, and finish your first task                         | [Getting started](getting-started.md)                 |
| Understand chat versus agent, models, modes, approval and goals      | [Chat and the agent](chat-and-agent.md)               |
| Give the agent files, lines, images, PDFs, a terminal or your editor | [Files and attachments](files-and-attachments.md)     |
| Let the agent run commands without losing control                    | [Running commands safely](running-commands-safely.md) |
| Commit, open pull requests, review, and fix failed CI                | [Git and pull requests](git-and-pull-requests.md)     |
| Find, group, pin, branch, archive and resume conversations           | [Sessions and history](sessions-and-history.md)       |
| Add your own rules, commands, hooks, plugins and tools               | [Extend it](extend-it.md)                             |
| Use the command line, remote control, schedules and alerts           | [Remote and automation](remote-and-automation.md)     |
| Know what leaves your machine                                        | [Privacy and security](privacy-and-security.md)       |
| Change a setting                                                     | [Settings](settings.md)                               |
| Fix a problem                                                        | [Troubleshooting](troubleshooting.md)                 |

Not sure what ClawAI can do? Run **ClawAI: What Can I Do Here?** from the Command
Palette. It lists everything in eight groups (Ask, Change, Review, Undo, Connect,
Create, Automate, Settings) and runs the one you pick.

## What you get

- **One place for many models.** Let ClawAI pick a model for you, or choose one
  yourself, or compare several answers side by side.
- **An agent that does the work.** It reads your project, proposes edits, runs
  checks, and reports back. You approve what matters.
- **Control at every step.** Pick how often it asks, stop it at any time, see and
  undo what it changed, and go back to an earlier message in a conversation.
- **Your rules, your style.** Keep project rules, reusable commands and response
  styles in a `.clawai` folder that you can share with your team.
- **Privacy by default.** Secret-looking files are never read, files you list as
  private stay private, secrets are hidden in logs, and a zero data retention mode
  is available.
- **Many ways in.** The chat panel, the command line, a code comment, a failed
  test or a problem in the editor can all start a run.

## Before you begin

- VS Code 1.106 or newer.
- A ClawAI account, and a ClawAI backend to connect to: the hosted service (the
  default) or one you run yourself. The extension is the editor side of ClawAI. Models, sign-in,
  history, limits and organization rules all come from the backend.
- A trusted workspace for anything that reads your whole project or changes files.
  In an untrusted workspace you can still chat and ask read-only questions.

## Notes on this guide

- Some features only work when your ClawAI account or backend supports them, or
  when you have a second device or machine set up. Those pages say so plainly
  with lines that start with **Needs:**.
- Several features are **off until you turn them on**, because they spend your plan
  allowance, send more to a model, or watch something for you. The page for each
  one names its setting and says it is off by default.
- Names in **bold** are what you see on screen. Command names appear as they do
  in the Command Palette (`Ctrl+Shift+P`, or `Cmd+Shift+P` on macOS), for example
  **ClawAI: Show Logs**.
- Keyboard shortcuts are given for Windows and Linux. On macOS use `Cmd` instead
  of `Ctrl`.
- The panel and the commands are translated into 12 languages besides English.

## More detail

This guide covers what you do. The technical pages sit next to it:

- [All feature pages](../wiki/features/README.md): one page per feature, with why it
  exists, how it works, limits, and what has and has not been tested.
- [Commands reference](../wiki/features/commands-reference.md): every command, its id,
  its title and its key.
- [Settings reference](../wiki/features/settings-reference.md): every setting, its
  default and where it can be set.
- [Command-line reference](../HEADLESS.md): every flag and exit code of `clawai`.

For the full list of changes in each version, see the
[changelog](../../CHANGELOG.md).

## Review when

- A page is added to or removed from this folder.
- A command, setting or key listed in a guide page is added, renamed or changes its default.

Last verified: 2026-12-24 against version 1.148.0.
