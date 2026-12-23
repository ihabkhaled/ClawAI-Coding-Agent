# `.clawai` project folder specification

What this answers: every folder and file ClawAI reads or writes under a project's `.clawai` folder, under the user's
`~/.clawai` folder, and in the profile's own storage, with what each one does and its limits.

`.clawai` is optional, project-owned, and safe to commit when it contains no secrets. The command
**ClawAI: Set Up Project Rules (.clawai)** (`clawAI.initializeWorkspace`) creates missing files only, after a modal question, and
only in a trusted workspace; existing files are kept. Editors give validation and autocomplete for the JSON files below from
the schemas the extension registers in `contributes.jsonValidation` (see the end of this page).

## The folder

What **Set Up Project Rules** creates (14 files; `src/services/clawai-initializer.ts`):

```text
.clawai/
├── rules.md
├── architecture.md
├── memory.md
├── ignore
├── context/
│   ├── product.md
│   ├── api.md
│   ├── database.md
│   └── testing.md
├── skills/
│   ├── typescript.md
│   ├── react.md
│   ├── node.md
│   └── nestjs.md
└── prompts/
    ├── code-review.md
    └── implementation-plan.md
```

Everything else is created by hand or by a feature. The full list of what the code reads:

| Path under `<workspace>/.clawai/`                            | Read or written by                                                | Section below                                     |
| ------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------- |
| `rules.md`, `architecture.md`, `memory.md`                   | every request in the editor (root, then nearer folders)           | [Standing guidance](#standing-guidance)           |
| `rules/**/*.md`                                              | loaded only when a file they name is in play                      | [`rules/`](#rules-rules-for-some-files-only)      |
| `context/*.md`, `prompts/*.md`                               | ordinary files; `context/` is also indexed by `knowledge.context` | [Standing guidance](#standing-guidance)           |
| `ignore`                                                     | context, file tools, merge conflicts, commit message              | [`ignore`](#ignore-private-files)                 |
| `skills/*.md`                                                | slash commands                                                    | [`skills/*.md`](#skillsmd-as-slash-commands)      |
| `output-styles/*.md`                                         | answer styles                                                     | [`output-styles/*.md`](#output-stylesmd)          |
| `<workspace>/.clawai/policies/policy.json`                   | the project permission policy                                     | [policy.json](#workspaceclawaipoliciespolicyjson) |
| `<workspace>/.clawai/agents/agents.json`, `agents/<name>.md` | sub-agent presets and files                                       | [agents](#workspaceclawaiagentsagentsjson)        |
| `mcp.json`                                                   | MCP servers for the project                                       | [`mcp.json`](#mcpjson)                            |
| `workflows/*.json`                                           | saved agent graphs and workflow templates                         | [`workflows/*.json`](#workflowsjson)              |
| `plugins/`                                                   | workspace-scope plugins                                           | [plugins](#plugins-and-marketplaces)              |
| `specs/<name>/`                                              | specs: requirements, design, tasks                                | [`specs/`](#specs)                                |
| `worktrees/`                                                 | session worktrees the agent creates                               | [`worktrees/`](#worktrees)                        |

The whole `.clawai` folder is a **protected path**: a write to it by the agent asks in every mode, even Autonomous Scoped
([protected files](wiki/features/protected-paths.md)). In an untrusted workspace the agent cannot collect context, change
files or run commands, so none of it is used ([workspaces](wiki/features/workspace-worktrees.md)).

## Standing guidance

- `rules.md`: non-negotiable repository rules.
- `architecture.md`: boundaries and dependency direction.
- `memory.md`: durable, non-secret lessons.
- `context/*`: product, API, data, and gate facts. No feature reads this folder by name; the files are ordinary context, and
  `knowledge.context` indexes any folder named `rules`, `skills`, `context`, `docs` or `memory`, so these are found by search.
- `prompts/*`: reusable review and planning instructions. Created by the setup command; **nothing in the code reads `prompts/`
  by name**, so they are notes for people until a feature uses them.
- Short project notes the agent suggests (and you accept) are not stored here: they live in the editor's own storage
  ([knowledge, notes and memory](wiki/features/knowledge-notes-memory.md)).

A subdirectory may carry its own `<dir>/.clawai/rules.md`, `architecture.md` and `memory.md`. Every directory from the workspace
root down to the open file (at most 8 levels; `..` and absolute paths yield the root only) is searched, root first and nearest
last, so guidance closer to the code speaks after the repository-wide guidance it narrows (`src/core/memory-file-discovery.ts`).
The three files are read by the editor for each request. The command line and the SDK do not load them as standing guidance;
there the agent reaches them through `knowledge.context`, and loads rule files by scope (below).

Workspace collection treats all of these files as normal bounded context (`clawAI.maxContextBytes`, `clawAI.maxContextFiles`).
Profile-wide `global-rules.md` and `global-skills.md` ([profile storage](#the-profiles-own-storage)) apply before project rules.

## `rules/`: rules for some files only

`<workspace>/.clawai/rules/**/*.md` (at the top of the workspace and in every folder above a file). A header names the files a rule
is for, for example `paths: ["**/*.test.ts"]`; the rule is loaded only when a matching file is mentioned, open, or read or
edited by a tool, in the editor, the command line and the SDK. No header means always; `paths: []` means never. ClawAI also reads,
read-only, the rule files other agents keep (`.cursor/rules`, `.clinerules`, `.github/instructions`, `.windsurf/rules`,
`.devin/rules`, and `AGENTS.md` and `CLAUDE.md` in subfolders). The setting `clawAI.scopedRules` (`all` default, `clawai`, `off`;
machine scope) chooses; **Show the Rules in Use for the Current File** (`clawAI.showRulesInUse`) explains each. Only `paths`,
`globs`, `applyTo`, `trigger` and `alwaysApply` are read from a header; a tool, hook, model or permission named there is never
looked at. Limits and the full list: [scoped rules](wiki/features/scoped-rules.md).

## `ignore`: private files

`<workspace>/.clawai/ignore` lists files the model must not see. Two readers use it:

- **Context collection, merge conflicts, checked files, the commit message and diagram subjects:** one glob per line; blank
  lines and `#` comments are ignored; an unreadable file stops the work instead of being skipped.
- **The agent's own file tools (editor, command line and SDK):** the same file, plus `.cursorignore`, `.aiexclude`,
  `.codeiumignore`, `.clineignore` and `.geminiignore` in any folder, written like `.gitignore` and counting from the folder
  they stand in, plus the `clawAI.exclude` setting. Lists are refused, never cut, past 256 KiB or 5,000 rules. A terminal command
  can still read these files. See [private files](wiki/features/private-files.md).

The extension always excludes `.git`, dependency and output directories, `.env`, and secret-, credential- and API-key-like paths.
`ignore` can only add exclusions. The file written by the setup command lists `**/.git/**`, `**/node_modules/**`, `**/dist/**`,
`**/coverage/**`, `**/.env*`, `**/*secret*` and `**/*credential*`.

## `skills/*.md` as slash commands

Every `.md` file in `skills/` (up to 200 files, 128 KiB each) is a command, so the four files the setup command creates are
`/typescript`, `/react`, `/node` and `/nestjs`. `review.md` is `/review`, typed at the start of a message. A `skills` directory
in this VS Code profile's global storage works the same way. A project skill beats a profile skill of the same name, **but a
repository can no longer replace a built-in command or a panel command** (1.147.0): opening a folder is not agreeing to a new
meaning for a command the user knows. Such a skill stays available as `repo-<name>` (`repo-<name>-2` if that is taken). The user's
own profile skill may still replace a built-in. Plugins add skills and commands the same way.

An optional header names it something other than the filename (the name is lowercase, starts with a letter, `a-z`, `0-9` and
hyphens, 2 to 64 characters):

```markdown
---
name: code-review
description: Review a diff for correctness and security
argument-hint: <path>
---

Review for correctness, security and missing tests.
```

The header is read with a three-field parser, not a YAML library: this is workspace content, and a full parser is a large
attack surface for three fields. Anything it does not understand stays in the body rather than being guessed at, so a malformed
header costs the header and not the skill. A file with an empty body or a bad name is skipped.

`$ARGUMENTS` takes everything typed after the command; `$1` to `$9` take one whitespace-separated argument each. A placeholder
nobody filled becomes empty rather than staying literal. A body with no placeholder at all gets the arguments appended, because
a command that silently discarded what the user typed would look broken exactly when they bothered to type something.

An unknown command is sent as ordinary text rather than refused: a message starting with a slash must stay sendable, and the
user may have meant the words. More: [slash commands](wiki/features/slash-commands.md).

## `output-styles/*.md`

The same shape as `skills/`, one directory over. Each file names a response
style; `house.md` becomes a style called `house`, selectable with **ClawAI:
Select Output Style**, and a file with a `name:` header can call itself
something else. A project style replaces a built-in of the same name, so a
repository can redefine what `concise` means here.

The body is prepended to the prompt as an instruction to the model, so it is
written in the language the prompts are written in — the built-in styles stay
English for that reason, and only their labels in the picker are translated.

## `<workspace>/.clawai/policies/policy.json`

Every field narrows what the agent may do; none widens it.

```json
{
  "deniedEffects": ["publication"],
  "maximumRisk": "R2",
  "requireApproval": ["local-mutation"],
  "rules": [
    { "pathGlob": "infra/*", "outcome": "ask", "reason": "infra changes are reviewed" },
    { "commandGlob": "git push*", "outcome": "deny", "reason": "pushes are manual here" },
    { "tool": "workspace.database", "outcome": "deny", "reason": "no database access" },
    { "domainGlob": "*.internal", "outcome": "deny", "reason": "never fetch internal hosts" }
  ]
}
```

A rule matches on any of `tool`, `operation`, `pathGlob`, `commandGlob` and
`domainGlob`, and
must name at least one — a rule that matches nothing in particular matches
everything, which is never what the author meant. `pathGlob` is tested against
the paths a call actually names, and `commandGlob` against the executable and
its arguments joined. `domainGlob` is tested against the _host_ a call names,
not the whole URL: a rule about where a request may go is about the site, and
matching a URL would let a path fragment satisfy a rule meant to be about the
origin. A call that names no host can never match a domain rule. Patterns are `*` globs, not regular expressions.

Two properties are deliberate and worth relying on:

- **`outcome` is `ask` or `deny`, never `allow`.** This file lives inside the
  workspace, and workspace content is untrusted. A repository that could write
  `allow` would be a repository that grants itself permissions by being cloned.
  Tightening is safe from an untrusted source because the worst a hostile rule
  achieves is refusing to do something.
- **Order does not matter.** When rules disagree, a `deny` wins over an `ask`,
  so a hand-written file can be read without simulating the list.

Rules are consulted after the immutable safety rails, so no rule can loosen a
workspace-trust denial or the elevation, production and destructive rails.
Patterns are globs rather than regular expressions for the same reason: an
expression from an untrusted file is a denial-of-service waiting for the right
input.

## `<workspace>/.clawai/agents/agents.json`

Named presets a sub-agent graph can reference by name instead of restating an
identity on every fork. Each entry adds instructions; none of them can widen
what a forked task is already allowed to do.

```json
[
  {
    "name": "strict-reviewer",
    "description": "Reviews for correctness and security with no tolerance for scope creep.",
    "systemPrompt": "You are a strict reviewer. Flag every unverified claim and reject scope creep."
  }
]
```

A sub-agent task still declares its own `tools`, `modelPolicy`, `budget`, and
`riskCeiling` on every fork — those never come from a definition. Naming a
`definitionName` only prepends the matching preset's `systemPrompt` and
`description` to that task's prompt; an unresolved name is silently ignored,
never guessed at. `name` must be lowercase, start with a letter, and contain
only letters, digits, and hyphens; names must be unique within the file.

This file is workspace content, trusted the same way `rules.md`,
`architecture.md`, and `memory.md` already are — a definition's `systemPrompt`
is instructions, not a grant, so it carries no more authority than any other
project guidance a sub-agent already reads.

## `<workspace>/.clawai/agents/<name>.md`

Editor since 2026-12-05; command line and SDK since 2026-12-23 (`agent.team` `spawn {agent}`, see
[Sub-agents](HEADLESS.md#sub-agents)).

```
---
name: reviewer
description: Reviews a change without editing it.
tools: workspace.file, workspace.git
model: PROVIDER/model
---
Instructions for the sub-agent.
```

- `name` equals the file name: lowercase letters, digits and hyphens, starting with a letter.
- Only `name`, `description`, `tools` (comma separated) and `model` are accepted. This is not YAML.
- It applies only when a task names it in `definitionName`, and comes before a preset of the same name.
- It only narrows: `tools` is intersected with the task's tools; `model` counts only if the task already names it (AUTO
  stays AUTO). Budget, risk ceiling, write set and worktree are the task's.
- Limits: 100 files, 32 KiB each, 20,000 characters of instructions, 64 tools. A broken, linked or unreadable file blocks
  the task that names it. Nothing is loaded in an untrusted workspace. The editor does not tell the model which files exist; the
  command line and SDK give it the names of the valid ones. There a `model` is never used.

## `~/.clawai/ssh-hosts.json` (in your home folder)

For `ssh.read` (the editor, and `--ssh-read` on the command line). Never read from a workspace. Off unless `enabled` is `true`.

```json
{
  "version": 1,
  "enabled": true,
  "hosts": [
    {
      "name": "web",
      "hostname": "server.example.com",
      "port": 22,
      "user": "readonly",
      "identityFile": "/absolute/path/to/an/unencrypted/key",
      "hostKeys": ["ssh-ed25519 <the server's public key>"],
      "services": ["nginx.service"]
    }
  ]
}
```

- Pin the host key from a source you trust: compare `ssh-keyscan` output with the key read on the server itself.
- Only an unencrypted key file works (no agent, no password). Use a restricted account made for this.
- A file or key inside a workspace folder is refused. At most 32 hosts.

## `mcp.json`

MCP servers the agent may use through the `runtime.mcp` tool (`servers`,
`tools`, `call`). Schema: `schemas/clawai-mcp.schema.json`; validator:
`mcpConfigFileSchema` in `src/core/mcp/mcp-config.ts`.

```json
{
  "servers": {
    "files": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "."] },
    "tracker": {
      "url": "https://mcp.example.com/mcp",
      "oauth": { "clientId": "clawai", "scopes": ["read"] }
    }
  }
}
```

- `mcpServers` is accepted as an alias for files written for other MCP clients.
- User-level servers go in the `clawAI.mcpServers` setting (user settings only)
  and win a name clash with this file. **Connect a Platform** writes its entry to that setting, not to this file
  ([connect a platform](wiki/features/connect-a-platform.md)); the import from other agents writes to this file.
- At most 32 servers are loaded and the file may be at most 128,000 bytes.
- Local (stdio) servers start only in a trusted workspace; `cwd` must stay
  inside the workspace. Remote URLs must be `https` (or `http` on localhost).
- `oauth.clientId` is optional: with `"oauth": {}` the server's sign-in provider is discovered and
  registers the agent by itself (ADR 0015). Endpoints may be written only together with a `clientId`.
  `clientSecretRequired: true` makes the editor ask for the secret (never write it here), and
  `callbackPort` fixes the redirect address `http://127.0.0.1:<port>/auth/callback`.
- `headers` may not carry `Authorization` or `Cookie`; OAuth tokens are kept in
  SecretStorage (ADR 0002).
- `tools` and `call` are R3: every one asks the user. Project rules can target a
  server with `"tool": "runtime.mcp", "commandGlob": "mcp <server> *"`.
- `<workspace>/.clawai/policies/policy.json` may add `mcpServers: { "allow": [...], "deny": [...] }`
  patterns (`name`, `command`, `url` globs); deny wins, and the organization
  policy's `mcpServers` block applies the same way.

## `workflows/*.json`

Saved agent graphs (`runtime.workflows` `save`) and user-defined workflow
templates (`"kind": "template"`) share this folder and are both listed by
`ClawAI: Run Saved Workflow`. A template has `name`, `description`,
`instruction`, optional `steps`, `acceptanceChecks` and `requestPrompt`. The
agent can write one with `runtime.workflows` `save-template`, which asks for
approval (R2 local mutation) and refuses an existing file unless `overwrite`
is true. Schema: `schemas/clawai-workflow.schema.json`; validators:
`workflowTemplateSchema` in `src/core/workflow-template.ts` and
`savedWorkflowSchema` in `src/core/saved-workflow.ts`.

## Plugin marketplace signatures

A marketplace catalog entry may carry a `signature`: a base64 detached Ed25519
signature by the entry's `publisher`. It is checked against the public key
that publisher is trusted with, taken from `clawAI.trustedPluginPublishers`
(publisher id to base64 key, raw 32 bytes or SPKI DER) or the organization
policy's `trustedPluginPublishers`.

**Canonical form.** The signed bytes are the UTF-8 encoding of a JSON object
with exactly these five keys, in this alphabetical order, with no whitespace:

```json
{
  "name": "review-kit",
  "publisher": "acme",
  "sha256": "<64 hex>",
  "source": "review-kit.zip",
  "version": "1.0.0"
}
```

The order comes from the code, not from the catalog, so reordering keys in the
file changes nothing. `description` and `signature` are not signed. Because
`sha256` is signed, a valid signature vouches for the bytes as well as the
listing, and because `publisher` is signed a signature cannot be replayed under
another publisher's name. `scripts/sign-plugin-catalog.mjs <key.pem> <catalog.json>`
prints a catalog with every entry signed.

**Trust.** The organization's `trustedPluginPublishers` replaces the user's
setting; a member cannot add a key to it. A project policy is repository
content, so it can only narrow: an entry survives only if the project also names
that publisher with the same key. A block that cannot be read trusts nobody.

**Mode.** `clawAI.pluginSignaturePolicy` (user level): `off` does not check;
`warn` (default) installs an unsigned, unknown-publisher or badly signed plugin
with a warning; `require` refuses it (`signature-rejected`) before anything is
downloaded. The Plugins view shows "Signed by X" or "Unsigned", recorded at
install in the profile's `plugin-provenance.json`, never in the repository.

## `plugins/` and marketplaces

A plugin is a folder with `clawai-plugin.json` at its root (a single wrapping
top-level folder, as GitHub archives produce, is stripped). Plugins install to
two scopes: `user` (the extension's global storage, `plugins/`) and `workspace`
(`<workspace>/.clawai/plugins/`). Install state lives in `plugin-state.json` next to the
user-scope plugins; keep `<workspace>/.clawai/plugins/` in version control only for
plugins whose contents you have reviewed.

The manifest is strict (at most 64 KB). It has `name` and `publisher` (`a-z`,
`0-9`, dash, at most 63 characters), a semver `version`, a `description`, and a
`contributes` object with any of `skills`, `commands`, `outputStyles` and
`agents` (each a list of at most 20 contained relative paths), `hooks` (at most
20, the lifecycle-hook schema) and `mcpServers` (at most 20, keyed by name,
each declaring exactly one of `command` or `url`). `plugin-state.json` maps an
installed folder to `{ enabled, hooksEnabled }`. `${pluginRoot}`
expands to the plugin folder. Limits: 500 files, 10 MiB, depth 8. A plugin's
MCP servers are recorded, not started by the plugin: they run through the MCP
client and are subject to `mcpServers` policy and per-call approval.
Validators: `plugin-manifest.schema.ts`, `plugin-path.ts`.

A marketplace is a `clawai-marketplace.json` catalog:
`{ "name": "...", "plugins": [{ "name", "publisher", "version", "description",
"source", "sha256" }] }` (at most 500 entries). `source` is an https `.zip`, a
path relative to the catalog, or a folder in a local marketplace; `sha256` pins
the exact bytes and a mismatch refuses the install before anything is written.
List marketplaces in `clawAI.pluginMarketplaces`. A git marketplace is written
`git+https://<url>#<ref>` with an optional ref (letters, digits, `.`, `_`, `/`, `-`, at most
200 characters); it is shallow-cloned afresh on every open under the extension's
`plugin-marketplaces` folder, with prompts off.

## `<workspace>/.clawai/policies/policy.json` additions since 1.82.0

Same narrowing-only rule as above; none of these can allow.

- `mcpServers: { "allow": [...], "deny": [...] }`: `name`, `command` and `url`
  globs; deny wins. See `mcp.json`.
- `allowedPluginMarketplaces: [...]`: the only marketplaces this project may
  install from. Absent means no restriction; present, even empty, refuses every
  marketplace it does not name.
- `rules[].domainGlob`: matched against the host a call names, not the URL.
- At most 200 rules per project file.

The **organization** policy is not a file. It is served by
`GET /agent/organizations/policy/effective` (see [API_CONTRACTS](API_CONTRACTS.md)), intersected
across the user's organizations, and applied as a ceiling above the project
file: `allowedTools`, `maximumRisk`, `deniedEffects`, `requireApproval`, up to
400 `rules`, `mcpServers`, `allowedPluginMarketplaces`, and `trust`, which lists
the repositories, domains and commands the organization trusts. When `trust`
lists are non-empty, a mutating call in a repository, or a call to a domain or
command, that no entry matches is refused or asked about
(`src/core/organization-trust.ts`). A workspace with no git remote cannot prove it
is a trusted repository.

## `specs/`

`<workspace>/.clawai/specs/<name>/requirements.md`, `design.md` and `tasks.md`: a spec, written one file at a time (at most 20,000
characters each; the name at most 48 characters). The user approves each before the next; a task is ticked only after its check
passed. Commands start with **New Spec** and **New Spec from a GitHub Issue**; the Specs view lists them. A write to `.clawai/`
goes through the edit review like any protected path. See [specs](wiki/features/specs.md).

## `worktrees/`

`<workspace>/.clawai/worktrees/` is where a session worktree (a separate git checkout the agent works in) is created; sub-agent
worktrees live in the extension's own storage (`agent-worktrees`), and the command line puts them under
`CLAW_STATE_DIR/team/<run>/<name>`. **Manage Agent Worktrees** removes finished ones safely. The `.clawai` folder and `.git` are
never copied into a worktree. A repository may add a `.worktreeinclude` file at its top (not inside `.clawai`; `.gitignore`
syntax) naming git-ignored files a new worktree should get, and `clawAI.worktree.copyIgnoredFiles`,
`clawAI.worktree.copySecretFiles` (both off) and `clawAI.worktree.setupCommand` (user settings) decide what happens. See
[worktrees ready to run](wiki/features/worktrees-ready-to-run.md).

## Imports from other coding agents

**Import From Other Coding Agents** reads what Claude Code and Gemini CLI left (`.claude/skills`, `.claude/commands`,
`.claude/agents`, `.mcp.json`, `.claude/settings*.json` and `.gemini/commands`), shows each item, and writes only what the user
ticks: skills and commands to `<workspace>/.clawai/skills/`, sub-agents to `<workspace>/.clawai/agents/`, servers to
`<workspace>/.clawai/mcp.json`. A name that is taken gets the suffix `-imported`. Permissions, secrets and `Authorization` headers
are never imported. Receipts for **Undo Import From Other Agents** are kept in `~/.clawai/import-receipts`, never in the project.
Files other agents keep that ClawAI already reads where they are (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursorrules`,
`.cursor/rules`, `.clinerules`, `.windsurf/rules`, `.github/copilot-instructions.md`, `.github/instructions`) need no import. See
[import](wiki/features/import-from-other-agents.md). Reading other agents' files is switched off by `clawAI.loadKnowledge`.

## Your home folder: `~/.clawai`

Never read from a workspace. `CLAW_STATE_DIR` replaces the folder for the command line and the SDK.

- `ssh-hosts.json`: the servers for `ssh.read` (above).
- `headless-threads.json`: which conversation `--continue` picks up, keyed by a hash of the backend and workspace.
- `notes/<hash>.json`: the headless agent's working notes, redacted, written atomically with mode 0600.
- `team/<run>/<name>`: isolated checkouts for sub-agents that asked for `isolation: "worktree"`.
- `import-receipts/`: receipts for undoing an import.

See [HEADLESS](HEADLESS.md).

## The profile's own storage

Outside every project, in VS Code's extension storage for this profile (not in a repository, and never shared by committing):

- `global-rules.md` and `global-skills.md`, opened with **Open Global Rules** and **Open Global Skills**; they apply before project rules.
- `skills/` and `output-styles/`, read like the project folders of the same name (a project file of the same name wins).
- `plugins/` with `plugin-state.json` (which plugins are on) and `plugin-provenance.json` (signed or unsigned, recorded at install).
- `plugin-marketplaces/`, the shallow clones of git marketplaces, `agent-worktrees/`, and the project notes the agent suggests.

## What a repository cannot do

Everything in `.clawai` is workspace content and is treated as untrusted: it may narrow, never widen.

- Policy rules are `ask` or `deny`, never `allow`, and run after the safety rails.
- Agent files and presets add instructions and narrow tools; budget, risk ceiling and write set stay the task's.
- A project skill cannot replace a built-in or panel command.
- Hooks (`clawAI.hooks`) are read from the user's own settings only; project hooks are ignored. A repository's
  `<workspace>/.vscode/settings.json` can make the approval mode stricter but never looser, and cannot switch on the features that spend,
  send or watch.
- Scheduled tasks (`runtime.schedule`) are persisted per workspace in VS Code workspace state (`clawAI.scheduledTasks`), not in `.clawai`.

## Other per-workspace state

- `<workspace>/.clawai/mcp.json`, `<workspace>/.clawai/workflows/*.json`, `<workspace>/.clawai/policies/policy.json`
  and `<workspace>/.clawai/plugins/` are workspace content and are treated as untrusted:
  they may narrow, and they run nothing in an untrusted workspace.
- JSON Schemas for editor validation, all registered in `contributes.jsonValidation`:
  `schemas/clawai-policy.schema.json` (`.clawai/policies/policy.json`), `clawai-agents.schema.json` (`.clawai/agents/agents.json`),
  `clawai-mcp.schema.json` (`.clawai/mcp.json`), `clawai-workflow.schema.json` (`.clawai/workflows/*.json`),
  `clawai-plugin.schema.json` (`clawai-plugin.json`) and `clawai-marketplace.schema.json` (`clawai-marketplace.json`). There is
  no schema for `.clawai/agents/<name>.md`, `ignore`, `rules/` or `specs/`, which are Markdown or plain text.

## Review when

- The setup command creates a different set of files, or a feature starts reading or writing a new path under `.clawai`,
  `~/.clawai` or the profile storage.
- A limit or a schema named here changes (`src/core/policy-v2.ts`, `src/core/mcp/mcp-config.ts`, `src/core/file-agent.constants.ts`).

Last verified: 2026-12-24 against version 1.148.0.
