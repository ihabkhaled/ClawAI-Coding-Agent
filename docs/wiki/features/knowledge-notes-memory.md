# knowledge.context, notes, rules, skills and memory

> The agent starts a run knowing your project's rules, can search them, keeps its own working notes, and reads your rule, skill and memory files in the order you set.

## Business why

- Teams already write rules in `CLAUDE.md`, `AGENTS.md` and rule files. Letting the agent follow them makes its output match the team's standards without per-user setup. 1.104.0: "The panel's agent now starts a run knowing the project's rules."
- Rules are advice, not authority: "they cannot add a tool, an approval or write access" ([TOOLS](../../TOOLS.md)). This keeps a cloned repository from widening what the agent may do ([SECURITY](../../SECURITY.md)).
- The repo applies this to itself: [RULES](../../RULES.md) rule 18 requires "the business, product and technical why, before and after" for every change.
- _Unknown - ask the owner and record the answer._ (No document gives the commercial value of rule-following beyond adoption.)

## Product why

- Problem: a model with no project knowledge breaks conventions, and long runs repeat reading what they already learned.
- Users: developers with repository rules; teams with shared skills; CLI users with `--load-knowledge`.
- How it shows up:
  - `knowledge.context` tool (`index`, `read`, `search`, `task`). In the panel since 1.105.0; `--load-knowledge` in the CLI (SDK `loadKnowledge: true`).
  - A rules summary in front of each new task: title, sections, rules under "never", "must" and "prohibition" headings, at most 3,000 characters, with a pointer to read the full file (1.104.0). Setting `clawAI.loadKnowledge` (default `true`, resource scope; constants in `src/sdk/knowledge-tool.constants.ts`).
  - `workspace.notes`: `add`, `read`, `replace`, `remove`, `clear`.
  - `<workspace>/.clawai` rules, architecture, memory (nested), `skills/*.md` as slash commands such as `/review`, output styles via **Select Output Style** (`clawAI.selectOutputStyle`; built-in default, concise, explanatory, learning; setting `clawAI.outputStyle`). Global `global-rules.md` and `global-skills.md` open with **Open Global Rules** and **Open Global Skills** (`src/services/global-context-service.ts`).
  - Backend thread memory: threads can have memory on or off (`useMemory`); [PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md) records a fixed server bug where runs with memory off still read saved memory.
- Acceptance criteria found: a nested `CLAUDE.md` in the folder a task mentions is found; a path outside the workspace is refused (1.105.0 host proof). A new conversation starts with an empty notebook, "so notes from an old task cannot steer it" (1.86.0).

## How it works

- `knowledge.context` ([TOOLS](../../TOOLS.md)): only markdown and knowledge folders inside the workspace; honours `.gitignore`; never enters `node_modules`, `dist` or `.git`. `read` returns 8,000 characters (a large file returns an outline with line ranges); `task` returns the governing rule, skill and instruction files with line ranges (6 KB at most). Results are marked untrusted and redacted. Files: `src/infrastructure/knowledge-tool-executor.ts`, `src/sdk/knowledge-*.ts` (corpus, chunks, index, search, task, read, sanitize), `src/services/runtime-studio-knowledge.ts`.
- Notes: at most 200 notes and 64 KB per conversation; 2,000 characters per note; secrets redacted; kept outside the workspace (`<state-dir>/notes`) so they cannot be committed; survive `--resume`. Files: `src/sdk/notes-store.ts`, `notes-tool.ts`.
- Memory files: every directory from the workspace root down to the open file is searched for `<workspace>/.clawai/rules.md`, `architecture.md`, `memory.md` (`MEMORY_FILE_NAMES`), root first and nearest last; the walk is depth-bounded and refuses `..` or an absolute path (F076, 0.95.0). `src/core/memory-file-discovery.ts`.
- Skills (F077): optional three-field header (`name`, `description`, `argument-hint`); `$ARGUMENTS` and `$1..$9`; project skills override profile-wide ones, but never a built-in or panel command (they become `/repo-<name>`, see [slash commands](slash-commands.md)); expansion happens once in the coordinator before any transport; an unknown command is sent as text. Built-in `/security-review` (F106). Files: `src/core/skill-definition.ts`, `src/core/slash-command.ts`, `src/services/skill-catalog-service.ts`, `src/infrastructure/vscode-skill-source.ts`.
- Output styles (F082): four built-in plus `<workspace>/.clawai/output-styles`; Plan mode is applied first as a constraint and the style second as a preference; style preambles stay English.
- Quoted as untrusted repository text; grants nothing.

## Suggested project notes (2026-12-23)

- What: after a run the agent may suggest one short note about the project. It is saved only when the user accepts the exact text in a dialog. **Show Project Notes** (`clawAI.showProjectNotes`) lists, edits and deletes notes; **Add Project Note** (`clawAI.addProjectNote`) writes one by hand.
- Why. Business: a returning user gets better answers without repeating facts. Product: before, lasting facts had to be typed into `<workspace>/.clawai/memory.md`; now one click keeps them. Technical: the tested store and gate from 2026-12-05 had no caller.
- Before and after: before, a run knew only repository files. After, up to 4,000 characters of saved notes go in front of each run (newest kept), labelled as user notes that grant nothing. This also holds when `clawAI.loadKnowledge` is off; delete a note to stop sending it.
- How: a run that may suggest is asked to end its answer with a `Suggested project note:` line, which is visible in the answer. No extra model call is made. Only Runtime V2 runs suggest. Files: `src/services/project-memory-*.ts`, `src/services/features/project-memory-feature.ts`, `src/sdk/project-memory-*.ts`.
- Storage: in the editor's own storage on this computer, one file per folder, never in the repository. At most 50 notes, 500 characters each, 16 KB in all (`src/sdk/project-memory.constants.ts`). ClawAI accounts used in the same VS Code profile share them.
- Security (memory poisoning): only the last line of a completed run's final answer can become a suggestion, and only in a conversation watched from its start that used nothing but local tools (files, editor intelligence, quality gates, local git, planning, questions). Web, browser, pull request, MCP, sub-agent, terminal and unknown tools stop suggestions for the whole conversation. So do attachments, prompts with links, pull request text or over 4,000 characters, resumed runs, compacted conversations, conversations opened from history, and any research, compare or chat request made meanwhile. Notes by hand always work in a trusted workspace.
- Secrets are refused with the redaction detector. Under zero data retention nothing is suggested or saved; deleting still works. An untrusted workspace neither sends nor changes notes. Hidden characters are removed before the text is shown.
- How it fails: a note that did not reach the disk is reported as not saved. A corrupt file reads as no notes.
- Setting: `clawAI.projectMemorySuggestions` (default `true`, application scope, so only your own settings count) turns suggestions off.
- Limits: files of a trusted workspace count as local, so a hostile file could still influence a suggestion; the user sees the exact text first. Messages added to the same conversation from another device are not seen.
- Not verified: tests exist (`tests/unit/project-memory-*.test.ts`) but were not re-run for this page, and it was not tried in a real editor or against a live model.

## Decisions

- Knowledge and rules are advice, never grants. Alternative rejected: letting repository files add tools or approvals.
- Skill header parsed by a three-field parser, not a YAML library: "a full parser is a large attack surface for three fields" ([CLAWAI_FOLDER_SPEC](../../CLAWAI_FOLDER_SPEC.md)).
- Notes live outside the workspace, so they cannot be committed and cannot leak into a repository ([TOOLS](../../TOOLS.md)).
- Fresh notebook for each new conversation (1.86.0).
- Memory order is precedence: nearest speaks last.
- Output styles reuse the skill parser, because F077 "was the gate for exactly this reuse" (F082).
- `clawAI.loadKnowledge` is on by default; the SDK uses an opt-in flag.

## History

- 2026-09-09: nested `.clawai` memory files (F076, 0.95.0).
- 2026-09-10: skills become slash commands (1.7.0); output styles (1.8.0).
- 2026-09-30: new conversation starts with an empty notebook (1.86.0).
- 2026-10-01: thread memory root cause recorded and fixed in the ClawAI monorepo; checked live (six runs with memory off all answered `NO-MEMORY`).
- 2026-10-02: repository knowledge and notes in the CLI and SDK (1.96.0, `feat(sdk): ... knowledge ...`).
- 2026-11-01: a run starts knowing `CLAUDE.md` or `AGENTS.md` (1.104.0); `knowledge.context` in the panel (1.105.0).

## Tests and evidence

- `tests/unit/knowledge-tool.test.ts`, `knowledge-tool-executor.test.ts`, `knowledge-headless.test.ts`, `knowledge-injection.test.ts`, `knowledge-parts.test.ts`, `knowledge-glob-match.test.ts`, `runtime-studio-knowledge.test.ts`, `adv-knowledge.test.ts`.
- `tests/unit/notes-tool.test.ts`, `notes-store.test.ts`, `notes-continuation.test.ts`, `create-agent-fresh-notes.test.ts`.
- `tests/unit/memory-file-discovery.test.ts`, `skill-definition.test.ts`, `skill-expansion.test.ts`, `skill-catalog-service.test.ts`, `slash-command.test.ts`, `output-style.test.ts`, `output-style-catalog.test.ts`, `built-in-skill-l10n.test.ts`.
- `tests/unit/project-memory-store.test.ts`, `project-memory-suggest.test.ts`, `project-memory-context.test.ts`, `project-memory-notes.test.ts`, `project-memory-run-watch.test.ts`, `project-memory-feature.test.ts`.
- Playwright: `tests/playwright/slash-commands.e2e.ts`.
- Live proof, as stated: 1.105.0 "Proven in a real VS Code extension host: the root file is read, a nested `CLAUDE.md` is found, and a path outside the workspace is refused." Thread-memory fix checked live on 2026-10-01 ([PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md)).

## Known gaps and risks

- The agent does not yet reliably recall a fact from a different conversation (1.74.0 known gap).
- Skill files can be absent or malformed; a bad header costs the header, not the skill.
- Attachments name screening cannot be extended by project config (F050).
- Knowledge search quality is bounded to markdown and knowledge folders only.

## Open questions

- GAP: Is cross-conversation recall a target, and for which release?
- GAP: Who set the 3,000 character rules summary cap?
- GAP: Should notes ever be shareable with the team?
- GAP: Should `loadKnowledge` be on for the CLI by default?

## Review when

- A command or setting of this feature (`clawAI.loadKnowledge`, `clawAI.outputStyle`, `clawAI.projectMemorySuggestions`) is added, renamed or changes its default.
- A limit in `src/sdk/knowledge-tool.constants.ts`, `src/sdk/notes-tool.constants.ts` or `src/sdk/project-memory.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
