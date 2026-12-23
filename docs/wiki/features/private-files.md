# Private files

> A file you list as private is never opened, searched, listed, changed or sent by the agent's own file tools.

## Why

- Business: a person who writes an ignore file expects it to work everywhere. One tool that ignores it is enough to lose their trust and, with it, the permission to open a client's repository.
- Product: one list, `.clawai/ignore`, plus the files other tools already use, so nobody writes the same rule twice.
- Technical: the lists were honoured only where context was gathered for a message. The tools the agent calls itself went around them.

## Was it a bug in 1.145.0? Yes (fixed in 1.147.0)

In 1.145.0 the agent's own file tool (`workspace.files` in `src/infrastructure/vscode-filesystem-tool-executor.ts`) did not look at `clawAI.exclude` or `.clawai/ignore`. Its only checks were the credential-name rule (`.env`, `id_rsa` and similar) and a size filter that skips `node_modules` and build output. So `read`, `stat`, `list`, `glob`, `search` (which opened every file and returned matching lines) and every write went straight to the file. The SDK and CLI tool (`src/sdk/file-tools*.ts`) were the same, and so were the code map, the symbol index, `@` suggestions, notebooks and file creation.

## How to use

- Write the paths in `.clawai/ignore` (or one of the five other files below, in any folder) in `.gitignore` syntax. Nothing to switch on.
- The setting `clawAI.exclude` (list of globs; the shipped default holds `**/.git/**`, `**/node_modules/**`, `**/dist/**`,
  `**/build/**`, `**/coverage/**`, `**/.env*`, `**/*secret*`, `**/*credential*`) counts too. See the settings reference for scope.
- Code: `src/core/private-files.ts`, `src/core/private-files-guard.ts`, `src/core/private-files-pattern.ts`,
  `src/core/private-files.constants.ts`, `src/infrastructure/vscode-private-files.ts`, `src/sdk/private-files-workspace.ts`.
- Tests: `tests/unit/private-files-guard.test.ts`, `tests/unit/private-files-sdk.test.ts`, `tests/unit/private-files-shipped-defaults.test.ts`,
  `tests/unit/vscode-filesystem-private-files.test.ts`, `tests/unit/vscode-file-creation-private-source.test.ts`.

## What is honoured now

| Path                                                                                          | Before                           | Now                                                                     |
| --------------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------- |
| Editor file tool: read, stat, list, glob, search, create, update, patch, rename, copy, delete | no                               | yes (`vscode-filesystem-tool-executor.ts`)                              |
| SDK and CLI file tools, and any SDK tool that names a path                                    | no                               | yes (`src/sdk/private-files-call.ts`, called by `executeWorkspaceTool`) |
| SDK knowledge tool (list and read)                                                            | no                               | yes                                                                     |
| Symbol and code index, `@` suggestions, code map                                              | no                               | yes                                                                     |
| Notebook reader                                                                               | no                               | yes                                                                     |
| File creation: the source file it converts, and the file it writes                            | no                               | yes                                                                     |
| Inline completion                                                                             | the setting only                 | the setting and every list                                              |
| Context for a message, merge conflicts, checked files                                         | `.clawai/ignore` and the setting | unchanged: still those two only, not the other tools' lists             |
| Git `diff` and `show` output                                                                  | no                               | no, see below                                                           |
| Commands run in a terminal                                                                    | no                               | no, see below                                                           |

Sub-agents and the model team use the same tools, so they follow the same lists.

## The lists

`.clawai/ignore`, `.cursorignore`, `.aiexclude`, `.codeiumignore`, `.clineignore`, `.geminiignore`, in any folder, written like `.gitignore`, counting from the folder they stand in. The `clawAI.exclude` setting counts too: your own value, and anything a repository adds, never less. The shipped entries that only keep big folders out (`node_modules`, `dist`, `build`, `coverage`, `.git`) are about size and do not make those folders private.

### The shipped default, for the file tools

The shipped `clawAI.exclude` also lists `**/.env*`, `**/*secret*` and `**/*credential*`. They are right for context the agent gathers on its own, and that behaviour is unchanged. For a file tool call they were too wide: they refused every source file whose name only contains `secret` or `credential`, so the agent could not read or edit a secret scanner. Two fixes, both for tool calls only:

- While you have not written a `clawAI.exclude` of your own, the file tools refuse the files that store a secret, not those names: `.env` and its variants (but not `.env.example`, `.env.sample`, `.env.template`), key and certificate files (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.crt`, `id_rsa` and the like), and credential files (`.npmrc`, `.netrc`, `.pypirc`, `credentials.json`, `secrets.yaml`, `.aws/credentials`). The list is `SHIPPED_SECRET_STORE_RULES` in `src/core/private-files.constants.ts`.
- The older name rule (`isSensitiveWorkspacePath`) also refused those source files, before this list existed. For a tool call it now lets a source or document file through when the name only has `secret` or `credential` in it (`staged-secret-scan.ts`, `secrets-guide.md`, `credential-store.ts`). Data files (`secret.json`), names with no extension and folders called `secrets` stay refused. The strict rule still guards everything else (attachments, context, the code map).

A list you wrote yourself is taken exactly as written, wide names included: write `**/*secret*` and the file tools refuse `staged-secret-scan.ts` again. An ignore file always counts. What a repository adds counts on top.

## What the agent is told

`src/x.txt: this file is excluded by .clawai/ignore. ClawAI does not open, change or send it. Do not try another way; ask the user if you need it.` Never any content. List, glob and search leave the names out and add one note that some results were left out.

## How it fails

- A list that cannot be read (too large, not text, unreadable) refuses every file it could cover, with the list's name. It never guesses.
- A workspace that is not on a local disk (virtual or remote file system) cannot be checked in the editor, so the editor file tool refuses it.
- Letter case, `..`, `\`, doubled slashes, a trailing dot or space, a `:stream` suffix and links are all tried; a link is tested by where it really points.
- The agent cannot edit a list without the protected-file question (`.clawai/` and the five other names are on the protected list).
- A file you attach yourself is your choice and is allowed.

## Security

A repository can add rules, never remove yours. A list is read each time a tool runs, so a change takes effect at once. Nothing new is sent anywhere.

## Not verified, and not covered

- Commands in a terminal (`cat`, `grep`, `git diff`) run as you. A list cannot stop a program the agent starts. Run in the sandbox or keep the file out of the folder.
- `git diff` and `git show` can still print a private file's changes. Not done: it needs a path list for every git call.
- The headless CLI reads lists from disk but has no way yet to pass your `clawAI.exclude` (`ToolLimits.privateExclude` exists and nothing fills it).
- A list in your user profile that applies to every folder is not built.
- Nothing was run in a real editor. Only unit tests ran (editor tool with a mocked VS Code, SDK tools on real temporary folders).

## Review when

- A file tool, index or reader is added or changed (it must go through the private-files guard), or the list of ignore file names in `src/core/private-files.constants.ts` changes.
- The headless CLI starts to pass `clawAI.exclude` (the last item above).

Last verified: 2026-12-24 against version 1.148.0.
