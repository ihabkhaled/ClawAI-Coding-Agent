# Extend it

You can teach ClawAI your project's rules, add your own commands, and connect extra
tools. Most of it lives in a `.clawai` folder at the top of your project, which is
safe to commit and share with your team as long as it holds no secrets.

## The .clawai folder

Run **ClawAI: Set Up Project Rules (.clawai)** to create starter files: `rules.md`,
`architecture.md`, `memory.md`, `ignore`, four notes in `context/`, four in `skills/`
and two in `prompts/`. It asks you to confirm, only adds files that are missing, and
needs a trusted workspace. The other items in the table you create yourself.

| Path                                       | What it is for                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `<workspace>/.clawai/rules.md`             | Rules the agent must follow in this project.                                                          |
| `<workspace>/.clawai/architecture.md`      | How the code is organized and which parts may depend on which.                                        |
| `<workspace>/.clawai/memory.md`            | Lasting lessons worth remembering (no secrets).                                                       |
| `<workspace>/.clawai/rules/*.md`           | Rules that say which files they are for (below).                                                      |
| `<workspace>/.clawai/context/*.md`         | Facts about your product, API, data and tests.                                                        |
| `<workspace>/.clawai/prompts/*.md`         | Reusable review and planning instructions.                                                            |
| `<workspace>/.clawai/ignore`               | Files ClawAI must not read: one pattern per line, `#` for comments.                                   |
| `<workspace>/.clawai/skills/*.md`          | Your slash commands (below).                                                                          |
| `<workspace>/.clawai/output-styles/*.md`   | Your response styles (below).                                                                         |
| `<workspace>/.clawai/policies/policy.json` | Extra limits for the agent (below).                                                                   |
| `<workspace>/.clawai/agents/agents.json`   | Named helper presets for sub-agents.                                                                  |
| `<workspace>/.clawai/agents/<name>.md`     | One helper agent, written as a Markdown file (below).                                                 |
| `<workspace>/.clawai/mcp.json`             | Extra tool servers (below).                                                                           |
| `<workspace>/.clawai/workflows/*.json`     | Saved workflows and templates (below).                                                                |
| `<workspace>/.clawai/specs/<name>/`        | Requirements, design and tasks written by **New Spec** (see [Chat and the agent](chat-and-agent.md)). |
| `<workspace>/.clawai/plugins/`             | Plugins installed for this project.                                                                   |

Only `rules.md`, `architecture.md` and `memory.md` are read automatically. A subfolder
can have its own `.clawai` with the same three files, and the ones closest to the
file you have open are read last. The notes in `context/` and `prompts/` are for you
and your team; ClawAI does not load them by itself. **ClawAI: Open Global Rules** and
**ClawAI: Open Global Skills** open a notes file that applies to all your projects in
this VS Code profile and is read first. The full layout is in
[the folder specification](../CLAWAI_FOLDER_SPEC.md).

The editor checks `policy.json`, `agents.json`, `mcp.json`, the workflow files,
`clawai-plugin.json` and `clawai-marketplace.json` as you type, with completion and error marks.

## Rules for some files only

Put a Markdown file in `<workspace>/.clawai/rules/` with a header such as
`paths: ["**/*.test.ts"]`, and ClawAI loads it only when a matching file is in play. A
file with no header is always loaded. ClawAI also reads, without copying, the rule files
you keep for other tools (Cursor, Cline, Copilot and Windsurf), and `AGENTS.md` and
`CLAUDE.md` in subfolders. `clawAI.scopedRules` is `all` (default), `clawai` (only
`.clawai/rules`) or `off`. **ClawAI: Show the Rules in Use for the Current File** lists
every rule file and why it applies or not. Rules are text for the model; they cannot add
a tool, an approval or write access. See
[Rules for some files only](../wiki/features/scoped-rules.md).

## Skills and slash commands

Every `.md` file in `<workspace>/.clawai/skills/` is a slash command. `release-check.md` becomes
`/release-check`, typed at the start of a message. Typing `/` shows the list.

```markdown
---
name: code-review
description: Review a diff for correctness and security
argument-hint: <path>
---

Review $ARGUMENTS for correctness, security and missing tests.
```

- The top block is optional. Without a `name`, the file name is the command name.
  Names use lowercase letters, digits and hyphens.
- `$ARGUMENTS` is everything typed after the command. `$1` to `$9` are single words.
  If the file has no placeholder, what you typed is added to the end.
- The starter skill files (`typescript.md`, `react.md`, `node.md`, `nestjs.md`) become
  commands too, such as `/typescript`. Delete the ones you do not want.
- ClawAI ships its own task commands: `/verify`, `/simplify`, `/explain-changes`,
  `/init`, `/interview`, `/fix-tests`, `/write-tests`, `/document`, `/debug`,
  `/release-notes` and `/security-review`, plus panel shortcuts such as `/compact`,
  `/model`, `/plan`, `/review`, `/today`, `/undo` and `/usage`. A command
  in your project with the same name as one of these does not replace it: for example a
  project `verify.md` is offered as `/repo-verify`. A command in your own global skills
  folder does replace a built-in one.
- An unknown command is sent as ordinary text.

See [Slash commands](../wiki/features/slash-commands.md).

## Helper agents

The agent can hand parts of a big job to helper agents that run in parallel with less
power than the lead. A file `<workspace>/.clawai/agents/<name>.md` defines one, with a
`name`, a `description`, a comma-separated `tools` list and an optional `model` above its
instructions. A file can only narrow the task that names it, and a broken file blocks
that task. You can also run a plan file of agents in stages from the command line. See
[Sub-agents and orchestration](../wiki/features/agent-team-orchestration.md).

## Output styles

A file in `<workspace>/.clawai/output-styles/` (for example `house.md`) defines a way answers
are written. Choose one with **ClawAI: Select Output Style** or the `clawAI.outputStyle`
setting. Built in: `default`, `concise`, `explanatory` and `learning`.

## Hooks

A hook runs your own command at a moment in a run. Add them in VS Code
settings under `clawAI.hooks`, not in `.clawai`, so that cloning a repository is not
enough to run code on your machine. Hooks are read only from your **user** settings;
hooks in a project's settings are ignored.

```json
"clawAI.hooks": [
  { "event": "before-tool", "toolGlob": "workspace.command",
    "command": "node", "arguments": ["scripts/check-command.mjs"], "blocking": true }
]
```

- Events that can be blocked: `before-tool` (a call is about to run), `approval-requested`
  (a call is about to ask you) and `sub-agent-start`.
- Events that only inform: `run-start` (a request is about to do its work), `run-end` (it is
  over, however it ended), `after-tool`, `interrupt` (a run stopped before finishing),
  `before-compaction`, `sub-agent-end` and `model-switch`. `run-end` fires exactly once per
  request: after a completed run, and after `interrupt` for a failed, cancelled, blocked,
  budget-paused or thrown run. It carries no outcome; use `interrupt` for the reason. The
  run never waits for these two, and a hook that fails or hangs cannot change the result.
- `toolGlob` is an optional pattern for the tool's name; `workspace.command` is the command
  tool. It applies to `before-tool`, `after-tool` and `approval-requested`.
- A hook marked `blocking` refuses when it exits with a failure, takes longer than 10
  seconds, crashes or cannot start. A hook can refuse, never approve: you are still asked.
- A hook reads one line of JSON on its standard input, for example
  `{"schemaVersion":1,"event":"interrupt","reason":"user"}`. It holds names and ids only,
  shortened and with secrets removed, never your prompt, a command or a file.
- Hooks run without a shell, only in a trusted workspace.

## Project policy

`<workspace>/.clawai/policies/policy.json` can only make the agent stricter. Rules can ask or
deny by tool, path, command or web host, for example `{ "commandGlob": "git push*",
"outcome": "deny", "reason": "pushes are manual here" }`. It cannot grant more than
your approval mode allows. The editor checks the file as you type. To make more files
always ask before the agent writes them, list them in `clawAI.protectedPaths` (see
[Chat and the agent](chat-and-agent.md)).

## Plugins and marketplaces

A plugin bundles commands, styles, hooks, helper personas and tool servers. It is a
folder containing a `clawai-plugin.json` with a name, publisher, version and what it
provides.

1. Run **ClawAI: Manage Plugins**, or open the **Plugins** view.
2. Choose install from a folder, then install for **User** (all projects) or
   **Workspace** (this project's `<workspace>/.clawai/plugins`).
3. Make sure it is enabled. A plugin's hooks stay off until you turn them on and confirm the
   exact commands.

**ClawAI: Browse Plugin Marketplaces** lists plugins from catalogs you add with the
`clawAI.pluginMarketplaces` setting: an https link to a `clawai-marketplace.json`, a
`git+https://...#ref` repository or a local folder. Each plugin is checked against
a fingerprint the catalog pins before it installs. An organization can limit which
catalogs are allowed. With the `clawAI.pluginSignaturePolicy` setting you can also
ask that plugins be signed by a publisher you trust (`off`, `warn` or `require`;
the default is `warn`), listing trusted publishers in `clawAI.trustedPluginPublishers`.
A catalog or download on a private, local or intranet address is refused unless you
turn on `clawAI.allowPrivatePluginSources` (off by default), which you should do only
for an intranet catalog you trust. See [Plugins, marketplaces and hooks](../wiki/features/plugins-hooks.md).

## MCP servers

MCP is a common way to connect extra tools and data, such as a filesystem, an issue
tracker or a database, to an AI agent. Describe servers in `<workspace>/.clawai/mcp.json` (this
project) or the `clawAI.mcpServers` setting (all projects; it wins a name clash).
Local servers use `command` and `args`; remote ones use an `https` `url` and can sign
in with OAuth.

Local servers only start in a trusted workspace, and **every** listing and call of
an MCP tool asks for your approval. Your organization can allow or deny servers.
A remote server whose address points at your own network or a cloud metadata address
is refused, and a server whose sign-in information is incomplete may be refused.

If a server needs an access token, run **ClawAI: Save MCP Server Token (Advanced
Setup)** (and **ClawAI: Remove MCP Server Token (Advanced Setup)** to take it away). The
token is typed once and kept in your operating system's secret storage, never in
`mcp.json`. See [MCP servers](../wiki/features/mcp.md) and [MCP tokens](../wiki/features/mcp-tokens.md).

## Connect a platform

**ClawAI: Connect a Platform** is the easy way to add a server. Pick GitHub, Jira,
Notion, Sentry, AWS, PostgreSQL or any of more than 200 entries from a list, grouped by
kind. ClawAI shows the exact address or command, the publisher, the sign-in, and exactly
what will be written to your user setting `clawAI.mcpServers`, and saves only after
you confirm. **ClawAI: Show Connected Platforms** lists them, and **ClawAI: Disconnect a
Platform** removes one. Some platforms need an app or token you create first; the list
says "Needs your own app". The addresses were checked against each vendor's own page,
not by a full sign-in. Product names belong to their owners; ClawAI is not affiliated
with or endorsed by them. See [Connect a platform](../wiki/features/connect-a-platform.md)
and the platform lists ([code and project management](../wiki/features/platforms-work.md),
[cloud and databases](../wiki/features/platforms-cloud.md),
[data and payments](../wiki/features/platforms-data.md),
[design and media](../wiki/features/platforms-design.md),
[documents and mail](../wiki/features/platforms-documents.md),
[quality and security](../wiki/features/platforms-quality.md)).

**Use my ClawAI connections.** If you already connected a platform on the ClawAI
website, **ClawAI: Use My ClawAI Connections** (setting `clawAI.connections.useClawAiAccount`,
off by default, your own settings only) lets the agent use it with no token on your
computer: the ClawAI server runs the tool. Every call still asks first, and **ClawAI:
Open My Connections** opens the website page. It appears once your ClawAI server supports
it. See [Use my ClawAI connections](../wiki/features/clawai-connections.md).

**Platform workflows.** **ClawAI: Start a Platform Workflow** picks a ready-made job,
such as planning and coding a ticket, and starts an agent run with a complete request.
See [Platform workflows](../wiki/features/platform-workflows.md).

## Import from other coding agents

**ClawAI: Import From Other Coding Agents** finds what Claude Code or Gemini CLI left in
your project and home folder (skills, commands, helper agents and project MCP servers),
shows a checklist, and imports only what you tick. It never imports keys, permissions or
hooks, never overwrites a file, and **ClawAI: Undo Import From Other Agents** removes what
it wrote. See [Import from other coding agents](../wiki/features/import-from-other-agents.md).

## Workflows and templates

Files in `<workspace>/.clawai/workflows/` are shared with your team. Run one with **ClawAI: Run
Saved Workflow**. A template has a `name`, `description`, `instruction`, optional
`steps` and `acceptanceChecks`, and `"kind": "template"`. You can also ask the agent
to save a workflow or template; it asks first and will not overwrite unless told to.

## Scheduled tasks

Ask the agent, for example: "Every 30 minutes, check whether the build is green, 5
times." It creates a scheduled task after you approve.

- You can also give a calendar schedule, for example "weekdays at 9:00" or "every Monday at 08:30". The agent turns it into five fields (minute hour day-of-month month day-of-week, in your computer's local time). Names such as `MON` are not understood, and it cannot fire more often than every 5 minutes.
- Repeats run every 5 minutes to 7 days, up to 100 times (10 unless you say
  otherwise). A one-off can be set up to 30 days ahead. Up to 20 tasks per project.
- Tasks run only while VS Code is open. A one-off that came due while it was
  closed is dropped, and a repeating task carries on from the next interval without
  catching up. Only trusted workspaces can schedule.
- Each run uses your normal approval mode and asks like any other run.
- **ClawAI: Manage Scheduled Tasks** lists them and deletes any you pick.

## Other switches in the editor

Each page says what it sends and costs. Each is off until you turn it on in your own settings, except the newer chat engine.

- `clawAI.codeLensEnabled`: shows **Explain**, **Generate tests** and **Document** above the
  first line of every file.
- `clawAI.chat.useRuntimeV2` (on; turn it off for the previous engine): answers a plain chat
  with the newer agent engine, which can only read your workspace. See [Runtime V2 runs](../wiki/features/runtime-v2-runs.md).

## Review when

- A folder, file or setting in the `.clawai` table is added, renamed or changes what reads it.
- A hook event, a slash command or a plugin or MCP rule changes.
- The platform catalog, the import formats or the scheduled-task limits change.

Last verified: 2026-12-24 against version 1.148.0.
