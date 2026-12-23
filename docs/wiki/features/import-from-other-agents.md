# Import from other coding agents

> One command finds what Claude Code or Gemini CLI left in your project and home folder, shows it as a checklist, and imports only what you tick.

## Why

- Business: people who already use another agent will not retype their skills, commands and MCP servers to try ours; three competitors import from each other ([Claude, Codex and Cursor comparison](../../parity/competitors-2026-12-claude-codex-cursor.md), item G15).
- Product: the work is already written. Importing it is one command and one checklist, with undo.
- Technical: the other agents' files are untrusted text. The import converts them to our own formats, drops everything that grants power, and writes only new files.

## Before and after

- Before: copy `<workspace>/.claude/commands/fix.md` by hand to `<workspace>/.clawai/skills/fix.md`, rewrite the MCP file, hope nothing secret came along.
- After: **Import From Other Coding Agents** (`clawAI.importFromOtherAgents`) or `clawai import` in a terminal (`--apply`, `--only <name>`, `--on-clash rename|skip`, `--undo`; without `--apply` it only lists). Each item shows where it comes from and where it will be written, with a preview. Nothing is written until you tick it and press OK. **Undo Import From Other Agents** (`clawAI.undoImportFromOtherAgents`) takes it back.

## What is imported

Formats read today from the vendors' own pages: Claude Code ([MCP](https://code.claude.com/docs/en/mcp), [sub-agents](https://code.claude.com/docs/en/sub-agents), [skills and commands](https://code.claude.com/docs/en/skills)) and Gemini CLI ([custom commands](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/custom-commands.md)); Copilot's repository files from [GitHub's page](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions).

| Found                                                                            | Written to                                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `<workspace>/.claude/skills/<n>/SKILL.md`, `<workspace>/.claude/commands/<n>.md` | `<workspace>/.clawai/skills/<n>.md` (home: the user skills folder)              |
| `<workspace>/.gemini/commands/<n>.toml` (`prompt`, `description`)                | `<workspace>/.clawai/skills/<n>.md`, `{{args}}` becomes `$ARGUMENTS`            |
| `<workspace>/.claude/agents/<n>.md`                                              | `<workspace>/.clawai/agents/<n>.md` (name, description, instructions only)      |
| `<workspace>/.mcp.json` (project servers)                                        | `<workspace>/.clawai/mcp.json`, same trust and approval as any workspace server |

Already read in place, nothing to import: `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursorrules`, `.cursor/rules`, `.clinerules`, `.windsurf/rules`, `.github/copilot-instructions.md`, `.github/instructions`.

## Never imported

- Tokens, keys, `Authorization` and cookie headers, environment values that look secret. The name is kept: an environment variable becomes `credential: { placement: { in: "env", name } }`, an `Authorization` header becomes a bearer sign-in marker. The value is asked for through the MCP token command.
- A server with a secret in its command line or address is skipped and named.
- Permissions, tool allow-lists, `permissionMode`, models, auto-approve settings: the item says they were not copied.
- Hooks: the file is listed as "not imported, review by hand".
- Commands that run shell (`!` lines, Gemini `!{...}` and `@{...}`): skipped and named.
- `sse` and `ws` MCP transports, servers over plain `http` to a remote host.

## Never overwrites

- A name that is taken is marked. You choose: keep both (the new one gets `-imported`) or skip it.
- Files are created with exclusive-create. `<workspace>/.clawai/mcp.json` is rewritten whole through a temporary file only to add servers, and not at all if it cannot be read.
- Undo removes only what the receipt (kept in the extension's own storage, or in `~/.clawai/import-receipts` for the command line, never in the repository) lists and only if it is byte-for-byte what was written; a file or server you changed since stays.

## Security

- Reads are bounded (64 KB a file, 100 files a folder, 128 KB and 32 servers for MCP; `src/core/agent-import/agent-import.constants.ts`) and never follow a link; each folder on the way must be a real folder.
- Nothing works in an untrusted workspace. Imported MCP servers are workspace-origin, so every list and call still asks.
- The receipt is never read from the repository, so a cloned project cannot ship one that names a file of yours. It is also checked: names must be plain file names, hashes must match, and paths come from this code, not the receipt. A receipt older than this version (inside `<workspace>/.clawai/`) is ignored.
- Home-folder items go to the user skills folder and only from the editor; the command line reads the project only.

## Not covered

- Codex (`~/.codex/prompts`, `config.toml`), Cursor (`<workspace>/.cursor/mcp.json`) and Windsurf/Cline MCP files: the vendors' pages could not be confirmed when this was built, so they are left out.
- Home-level Claude MCP servers (`~/.claude.json` also holds tokens), user-level sub-agents, extra files next to a skill's `SKILL.md`.
- Values like `${VAR}` in MCP env are dropped, not expanded.

## Not verified

- Not re-run for this page. Not opened in a real editor window; the checklist's look is untested.

## Where the code and tests are

- Code: `src/core/agent-import/` (`agent-import-convert.ts`, `agent-import-mcp.ts`, `agent-import-text.ts`, `agent-import.constants.ts`), `src/infrastructure/agent-import-files.ts`, `src/infrastructure/agent-import-apply.ts`, `src/services/features/import-settings-feature.ts`, `src/headless/import-cli.ts`.
- Tests (in `tests/unit/`): `agent-import.test.ts`, `agent-import-trust.test.ts`, `import-settings-feature.test.ts`.
- There is no setting for this feature. Lists of all commands and settings: [commands reference](commands-reference.md), [settings reference](settings-reference.md).

## Review when

- A command or flag of this feature is added, renamed, or another agent's format is added to the import.
- A limit or a secret pattern in `src/core/agent-import/agent-import.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
