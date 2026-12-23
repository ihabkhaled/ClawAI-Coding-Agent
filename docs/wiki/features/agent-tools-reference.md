# Agent tools, hooks, file kinds and other lists

> One page that lists what the agent can call and every fixed list of kinds in the product: the tools of the editor panel
> (50 tool names in the classification table, plus the file creation, media, web, pull request and dependency tools), the tools of the
> command line and SDK, the hook events, the file, media and diagram kinds, the slash commands, the command line
> subcommands and the platform catalog groups. Every row says which page explains it.

## What it is

- A tool is something the agent may call during a run, for example "read a file" or "open a pull request". The model sees a short
  description, the policy decides per call whether to allow, ask or refuse, and the call goes to an executor in `src/infrastructure/`.
- Two sets exist because the product has two hosts:
  - **The editor panel** registers the runtime tools below (`src/infrastructure/*-tool-executor.ts`, classified in
    `src/core/runtime/runtime-operation-classification.ts`).
  - **The command line and the SDK** register a smaller set of host-free tools: `workspace.file`, `workspace.command`, `workspace.git`,
    `workspace.notes`, `workspace.shell`, `workspace.web`, `runtime.mcp`, `process.watch`, `workspace.pr`, `code.gates`, `task.plan`,
    `knowledge.context`, `http.request`, `browser.page`, `vision.describe`, `agent.team`, `ssh.read`, `workspace.contract`
    (18 tools). Their operations, grants, limits and what is asked in each mode are in
    [TOOLS](../../TOOLS.md) (generated from the code), and the decision for every operation in [PERMISSION_MATRIX](../../PERMISSION_MATRIX.md).
- The panel's file tool is named `workspace.files` and the SDK's `workspace.file`; they are the same idea in two hosts ([tool-file](tool-file.md)).

## Tools of the editor panel

Operations are the names the model passes. "Mode" is the default behaviour (see [permission-modes-approvals](permission-modes-approvals.md)):
reads run in every mode, writes are removed in Plan and asked in Ask, and the risky ones always ask.

| Tool                                           | Operations                                                                                                                                                  | What it is for                                                                                                                                                  | Page                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `workspace.files`                              | read, list, glob, search, stat, create, update, patch, delete, rename, copy, mkdir, artifact, binary-metadata                                               | Read, search and change files inside the workspace folder; search and glob answer within 20 seconds with what they found                                        | [tool-file](tool-file.md)                                                                  |
| `workspace.git`                                | status, diff, log, blame, branches, tags, remotes, stage, unstage, commit, fetch, pull, push, merge, rebase, revert, cherry-pick, stash, worktrees and more | Look at the repository; the changing operations need a second switch and ask                                                                                    | [tool-git](tool-git.md)                                                                    |
| `workspace.command`                            | run                                                                                                                                                         | Run one program with arguments (no shell); every program is named                                                                                               | [tool-command-shell-process](tool-command-shell-process.md)                                |
| `workspace.shell`                              | run                                                                                                                                                         | Run a shell script (pipes, `&&`); off unless `clawAI.tools.shellEnabled`, always asked                                                                          | [tool-command-shell-process](tool-command-shell-process.md)                                |
| `workspace.process`, `process.watch`           | create, write, inspect, interrupt, terminate and more; start, status, output, wait, list, stop                                                              | Keep a dev server or long job running and look at it                                                                                                            | [tool-command-shell-process](tool-command-shell-process.md)                                |
| `workspace.services`                           | discover, register, restore, start, start-all, restart, stop, list                                                                                          | Start and stop the project's own development services                                                                                                           | [tool-command-shell-process](tool-command-shell-process.md)                                |
| `workspace.container`                          | engine-info, images, containers, logs, exec, start, stop, build, compose-up, compose-down and more                                                          | Look at and control Docker, Podman and Compose resources the agent owns                                                                                         | [tool-command-shell-process](tool-command-shell-process.md)                                |
| `code.gates`, `workspace.quality`              | detect, run, report; discover, plan, run, report, list-findings                                                                                             | Find and run the project's own checks, and record findings                                                                                                      | [code-review](code-review.md)                                                              |
| `workspace.dependency-audit`, `workspace.scan` | run; import                                                                                                                                                 | Run an installed dependency scanner; read a SARIF scanner report into findings                                                                                  | [code-review](code-review.md)                                                              |
| `workspace.intelligence`                       | diagnostics, definition, references, hover, implementations, query, refresh, estimate-context, invalidate                                                   | Ask the editor's language servers; answer with no model call                                                                                                    | [after-edit-checks](after-edit-checks.md)                                                  |
| `workspace.editor`                             | open-editors, selection, problems, terminal, debugger                                                                                                       | Look at what you have open, the Problems list, the last terminal commands and a paused debugger; off unless `clawAI.tools.editorEnabled`                        | [editor-readers](editor-readers.md)                                                        |
| `workspace.notebook`                           | read, replace-cell, insert-cell, delete-cell, run-cell, run-all                                                                                             | Edit and run Jupyter notebook cells                                                                                                                             | [notebooks](notebooks.md)                                                                  |
| `workspace.pull-request`, `workspace.pr`       | draft, publish, fetch-checks, fetch-failure-logs, view, review, merge, runs, logs and more                                                                  | Open and follow a GitHub pull request through your own `gh` sign-in                                                                                             | [tool-pull-requests](tool-pull-requests.md)                                                |
| `workspace.database`                           | profiles, discover, introspect, query, explain, migration-dry-run, migration-apply                                                                          | Bounded queries (read-only on the server for PostgreSQL, MySQL, CockroachDB, Oracle and SQLite) and reviewed migrations. Built but not reachable yet, see below | [PERMISSION_MATRIX](../../PERMISSION_MATRIX.md)                                            |
| `workspace.web`                                | search, fetch, crawl, extract                                                                                                                               | Search the web and read pages                                                                                                                                   | [tool-web-research](tool-web-research.md)                                                  |
| `http.request`                                 | request, get, send                                                                                                                                          | Call your own API on hosts you allow (`clawAI.tools.httpAllowHosts`)                                                                                            | [tool-http](tool-http.md)                                                                  |
| `workspace.contract`                           | list, check                                                                                                                                                 | Check an API against an OpenAPI or Postman file; off unless `clawAI.tools.contractChecksEnabled`                                                                | [tool-contract](tool-contract.md)                                                          |
| `ssh.read`                                     | hosts, os, uptime, disk, memory, processes, ports, service-status, service-logs, containers                                                                 | Read-only look at a server you listed                                                                                                                           | [tool-ssh](tool-ssh.md)                                                                    |
| `browser.page`, `workspace.browser`            | open, snapshot, click, type, screenshot and more; launch, new-context, navigate, observe and more                                                           | Open your web app in a hidden browser, test it as phone, tablet or desktop, collect evidence                                                                    | [tool-browser](tool-browser.md), [browser-evidence](browser-evidence.md)                   |
| `desktop.screen`                               | windows, screenshot, click, type, key, scroll, drag, tree, stop and more                                                                                    | Operate an app inside a separate container screen; built but not reachable yet, off                                                                             | [desktop-screen](desktop-screen.md)                                                        |
| `vision.describe`                              | describe                                                                                                                                                    | Describe an image or screenshot                                                                                                                                 | [vision-attachments-media](vision-attachments-media.md)                                    |
| `workspace.create-file`                        | create, formats                                                                                                                                             | Turn text into a finished PDF, Word, Excel or other file; off unless `clawAI.tools.createFilesEnabled`                                                          | [file-creation](file-creation.md)                                                          |
| `workspace.create-media`                       | models, image, audio, video                                                                                                                                 | Make an image, audio clip or short video with a model of your account; off unless `clawAI.tools.mediaCreationEnabled`, asks every time                          | [media-creation](media-creation.md)                                                        |
| `workspace.diagram`                            | formats, render, create                                                                                                                                     | Make a diagram file on your computer                                                                                                                            | [diagram-files](diagram-files.md)                                                          |
| `workspace.artifact`                           | prepare, publish                                                                                                                                            | Share a text file as a hosted page after a secret scrub and your approval                                                                                       | [vision-attachments-media](vision-attachments-media.md)                                    |
| `workspace.planning`, `task.plan`              | export, adopt, validate, set-tasks, list-tasks and more; set, update, list, next                                                                            | Keep and export the plan and the task list                                                                                                                      | [task-plan-goals-flagship](task-plan-goals-flagship.md), [plan-comments](plan-comments.md) |
| `knowledge.context`                            | index, read, search, task                                                                                                                                   | Read project rules, notes and memory                                                                                                                            | [knowledge-notes-memory](knowledge-notes-memory.md)                                        |
| `runtime.goal`                                 | declare, resolve, status                                                                                                                                    | State what "done" means; `runtime.end` refuses while a check is open                                                                                            | [goal-mode](goal-mode.md), [task-plan-goals-flagship](task-plan-goals-flagship.md)         |
| `runtime.end`                                  | end                                                                                                                                                         | Declare the run finished or abandoned                                                                                                                           | [runtime-v2-runs](runtime-v2-runs.md)                                                      |
| `runtime.ask`                                  | ask                                                                                                                                                         | Ask you one multiple-choice question when a decision is yours                                                                                                   | [runtime-v2-runs](runtime-v2-runs.md)                                                      |
| `runtime.notify`                               | notify                                                                                                                                                      | Tell you something worth leaving what you are doing for                                                                                                         | [runtime-v2-runs](runtime-v2-runs.md)                                                      |
| `runtime.monitor`                              | wait                                                                                                                                                        | Wait for one workspace file to exist, go missing, change or match a pattern (at most ten minutes)                                                               | [tool-command-shell-process](tool-command-shell-process.md)                                |
| `runtime.advisor`                              | consult                                                                                                                                                     | Ask one different model for a second opinion on one question                                                                                                    | [model-team](model-team.md)                                                                |
| `runtime.agents`, `agent.team`                 | run; spawn, status, wait, result, cancel, message, inbox                                                                                                    | Hand parts of a job to scoped helper agents                                                                                                                     | [agent-team-orchestration](agent-team-orchestration.md)                                    |
| `runtime.board`, `runtime.messages`            | post, read; peers, send, receive                                                                                                                            | A shared note board and direct messages between agents (and other windows of the same user)                                                                     | [agent-team-orchestration](agent-team-orchestration.md)                                    |
| `runtime.integration`                          | integrate                                                                                                                                                   | Merge the commits of isolated sub-agents and rerun the gates                                                                                                    | [agent-team-orchestration](agent-team-orchestration.md)                                    |
| `runtime.review`                               | run                                                                                                                                                         | Review the change with two to four independent reviewer agents                                                                                                  | [code-review](code-review.md)                                                              |
| `runtime.flagship`                             | run                                                                                                                                                         | Run a flagship plan in stages                                                                                                                                   | [task-plan-goals-flagship](task-plan-goals-flagship.md)                                    |
| `runtime.worktree`                             | enter, exit, status                                                                                                                                         | Work in an isolated git worktree                                                                                                                                | [workspace-worktrees](workspace-worktrees.md)                                              |
| `runtime.schedule`, `runtime.workflows`        | create, list, delete; save, load, list, save-template                                                                                                       | Schedule a prompt for later; save an agent graph to run again                                                                                                   | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md)                    |
| `runtime.remote`                               | list, create, trigger, status                                                                                                                               | Jobs on your paired devices                                                                                                                                     | [scheduler-routines-cloud-runners](scheduler-routines-cloud-runners.md)                    |
| `runtime.mcp`                                  | servers, tools, call                                                                                                                                        | Call tools of MCP servers; every call asks                                                                                                                      | [mcp](mcp.md), [clawai-connections](clawai-connections.md)                                 |
| `runtime.journal`, `runtime.evidence`          | save, load, search, safe-export, delete; build, verify, render-markdown, export-markdown, export-zip                                                        | The encrypted run record and the evidence bundle                                                                                                                | [runtime-v2-runs](runtime-v2-runs.md)                                                      |
| `runtime.elevation`                            | execute                                                                                                                                                     | One administrator operation from a typed recipe, with the system's own consent; credentials never enter the model                                               | [sandbox-redaction-secrets](sandbox-redaction-secrets.md)                                  |

Every tool is subject to the protected files rule ([protected-paths](protected-paths.md)) and to private files ([private-files](private-files.md)).
Tools that read the web, mail or files written by strangers treat their text as data, never as instructions.

## Tools with no page of their own

- **`workspace.database`.** The tool and its safety rules exist (`src/infrastructure/database-tool-executor.ts`, `src/services/database-workbench-service.ts`, `src/core/database-statement-policy.ts`): twelve engines, a time limit of 100 ms to 10 minutes per statement (30 s default), a read-only session for reads, writes asked, production writes switched off in code.
  **Not wired:** nothing in the extension creates a database profile (`DatabaseProfileVault.save` in `src/services/database-profile-vault.ts` has no caller outside tests), so `profiles` answers an empty list and there is no target to query. There is no command and no setting for it.
- **Deferred tools.** `workspace.container`, `workspace.database`, `workspace.notebook`, `workspace.services`, `runtime.flagship`, `runtime.integration`, `runtime.schedule`, `runtime.workflows`, `runtime.board`, `runtime.monitor` and `runtime.worktree` are announced as short stubs; the model loads the full definition with `runtime.tool_search` (at most 5 per search) when it needs one (`src/core/runtime/runtime-deferred-tools.constants.ts`). This keeps the request small.
- **`workspace.container`, `workspace.services`.** Look at and control Docker, Podman and Compose resources, and the project's own development services, only those the agent itself owns. Every changing operation asks.
- **`workspace.artifact`.** Scrubs a workspace text file of credentials, shows the exact preview, and uploads it as a hosted page only after you approve; a credential that survives the scrub blocks it. Zero data retention refuses it ([zero-retention-privacy](zero-retention-privacy.md)).
- **`runtime.elevation`.** One administrator operation from a typed recipe. The system's own consent screen asks, credentials never enter the model or the extension (`src/services/elevation-broker-service.ts`, `src/infrastructure/native-elevation-adapter.ts`). Needs the desktop editor.
- **`runtime.journal`, `runtime.evidence`.** The encrypted run record and the sanitized evidence bundle that [runtime-v2-runs](runtime-v2-runs.md) uses for resume and for the Session Recap command.

## Hook events

A hook is a command you set in `clawAI.hooks` (user settings only). There are 10 events (`src/core/lifecycle-hook-events.constants.ts`):

| Event                  | When                                                                                                  | May refuse the action |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | --------------------- |
| `run-start`, `run-end` | The run begins or ends. Accepted by the setting; nothing fires them yet                               | no                    |
| `before-tool`          | Before a tool call                                                                                    | yes, when `blocking`  |
| `after-tool`           | After a successful call; runs once per batch of calls to the same tool, plus at most one trailing run | no                    |
| `approval-requested`   | An approval card is shown                                                                             | yes, when `blocking`  |
| `interrupt`            | The run is interrupted                                                                                | no                    |
| `before-compaction`    | Before a conversation is summarized                                                                   | no                    |
| `sub-agent-start`      | A helper agent starts                                                                                 | yes, when `blocking`  |
| `sub-agent-end`        | A helper agent ends                                                                                   | no                    |
| `model-switch`         | The model changes (for example after a fallback)                                                      | no                    |

A blocking hook that crashes, hangs or cannot start refuses the action. Details: [plugins-hooks](plugins-hooks.md).

## File kinds the agent or you can create

| Kind                             | Formats                                                                               | Page                                |
| -------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------- |
| Documents                        | `pdf`, `docx` (alias word), `xlsx` (excel), `pptx` (powerpoint), `odt`, `rtf`, `epub` | [file-creation](file-creation.md)   |
| Text and data                    | `csv`, `json`, `html`, `md`, `txt`, `zip`                                             | [file-creation](file-creation.md)   |
| Images                           | `png`, `jpeg`, `webp`, `gif`                                                          | [media-creation](media-creation.md) |
| Audio                            | `mp3`, `wav`                                                                          | [media-creation](media-creation.md) |
| Video                            | `mp4`, `webm`; 4 to 8 seconds                                                         | [media-creation](media-creation.md) |
| Diagrams (made on your computer) | draw.io (`drawio`), Excalidraw, Mermaid, PlantUML, Graphviz, D2, Structurizr, SVG     | [diagram-files](diagram-files.md)   |

Limits (`src/core/file-creation.constants.ts`, `src/core/media-creation.constants.ts`): text for a file up to 200,000 characters, title up to 120, a finished
file up to 32 MB; a downloaded image up to 30 MB, audio and video up to 45 MB; a media prompt up to 3,500 characters.

## Slash commands

- Task commands written by us (a prompt for the agent): `/verify`, `/simplify`, `/explain-changes`, `/init`, `/interview`, `/fix-tests`, `/write-tests`,
  `/document`, `/debug`, `/release-notes`, plus `/security-review`. Source: `src/core/built-in-task-skills.constants.ts` and `src/core/built-in-skills.constants.ts`.
- Panel commands (run by the editor, alone in the box): `/clear`, `/compact`, `/connect`, `/export`, `/model`, `/plan`, `/review`, `/today`, `/undo`, `/usage`
  (`src/core/panel-commands.constants.ts`). Page: [slash-commands](slash-commands.md).
- The terminal chat (`clawai chat`) has its own: `/help`, `/exit` (or `/quit`), `/new`, `/thread`, `/history` (`src/headless/chat-commands.ts`). Page: [cli-scripts-and-chat](cli-scripts-and-chat.md).

## Command line

- `clawai -p "<task>"` with about 80 flags (79 long flag names are parsed in `src/headless`): [HEADLESS](../../HEADLESS.md) (the Flags table, exit codes and events) and [headless-cli](headless-cli.md).
- Subcommands: `clawai chat` ([cli-scripts-and-chat](cli-scripts-and-chat.md)), `clawai import` ([import-from-other-agents](import-from-other-agents.md)), `clawai orchestrate` ([agent-team-orchestration](agent-team-orchestration.md), [ORCHESTRATION](../../ORCHESTRATION.md)). Entry point: `src/headless/headless-main.ts`.
- SDK: `createAgent` and `runAgent` ([sdk](sdk.md)).

## Platform catalog groups

231 ready-made platform entries in `src/core/platforms/catalog/`, 26 ready-made jobs in `src/core/platforms/workflows/`.

| Group                                        | Entries | Page                                          |
| -------------------------------------------- | ------- | --------------------------------------------- |
| Code, CI/CD and project management           | 32      | [platforms-work](platforms-work.md)           |
| Documents, mail, calendar and communication  | 32      | [platforms-documents](platforms-documents.md) |
| Design, diagrams, media and website builders | 36      | [platforms-design](platforms-design.md)       |
| Cloud, hosting and databases                 | 48      | [platforms-cloud](platforms-cloud.md)         |
| Data, payments, AI and developer tools       | 47      | [platforms-data](platforms-data.md)           |
| Monitoring, security and testing             | 36      | [platforms-quality](platforms-quality.md)     |
| Jobs on connected platforms                  | 26      | [platform-workflows](platform-workflows.md)   |

How to add one of them: [connect-a-platform](connect-a-platform.md).

## Other fixed lists

- Chat participant: `@clawai` in VS Code's Chat view (`contributes.chatParticipants`, id `clawai.coding-agent`). Page: [chat-and-streaming](chat-and-streaming.md).
- Views, keybindings, walkthrough and `.clawai` file schemas: [webview-views-commands](webview-views-commands.md).
- Output styles: `default`, `concise`, `explanatory`, `learning` and your own ([knowledge-notes-memory](knowledge-notes-memory.md)).
- Permission modes: Plan, Ask for Approval, Auto Edit, Autonomous Scoped, Strict ([permission-modes-approvals](permission-modes-approvals.md)).
- Effort levels: Low, Medium, High, Max, XHigh, Ultra; speed 1X, 1.5X, 2X ([settings-reference](settings-reference.md)).
- Settings: [settings-reference](settings-reference.md). Commands: [commands-reference](commands-reference.md). Code by feature: [code-map-by-feature](code-map-by-feature.md).

## Where the code and tests are

- Tool names and classes: `src/core/runtime/runtime-operation-classification.ts`; deferred tools: `src/core/runtime/runtime-deferred-tools.constants.ts`; executors: `src/infrastructure/*-tool-executor.ts`.
- Tests: `tests/unit/permission-matrix.test.ts` fails when a tool operation is not classified; `tests/unit/tools-doc.test.ts` fails when [TOOLS](../../TOOLS.md) is stale; `tests/unit/headless-doc.test.ts` checks the flag table.

## Review when

- A tool, an operation, a hook event, a file or media format, a slash command or a command line subcommand is added, renamed or removed.
- The platform catalog changes size.

Last verified: 2026-12-24 against version 1.148.0.
