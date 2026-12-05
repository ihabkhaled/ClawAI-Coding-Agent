# Feature backlog, 2026-12-05

Comparison of this agent (1.139.0) with Claude Code, Codex, Cursor and Google Antigravity, and a ranked list of what to
build next. This is a proposal. Nothing here is approved, scheduled or promised.

## How to read it

- **Basis.** Vendor pages read on 2026-12-05 (see [Sources](#sources)), and this repository's code, `docs/ROADMAP.md`,
  `docs/parity/PARTIAL_REMAINDERS.md` and README. Several vendor pages were long and only their first part was read, so
  the comparison is not exhaustive.
- **"Not found"** means a text search of `src/` and `package.json` found nothing. It was not proven in a running editor.
  Check again before starting an item.
- **Size** is an unvalidated estimate for one engineer with tests, 12 locales and docs: S up to 2 days, M 3 to 5 days,
  L 1 to 3 weeks, XL more.
- **Security risk** is the risk the feature adds: Low, Medium, High.
- **Rank** weighs user value, then risk reduced, then size.

## Where we stand

| Area                                   | Here today                                         | Others                                                                         |
| -------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------ |
| Model-reviewed approvals               | Not found (approval modes and rules only)          | Claude Code auto mode (classifier); Codex auto-review (fails closed)           |
| Protected write paths                  | `.git`, `.ssh`, secret names; not `.vscode`        | Claude Code and Codex keep config and hook paths protected                     |
| Sandbox                                | Opt-in; Linux, macOS, Docker; no Windows OS option | Codex: on by default, network off, Windows included, domain proxy              |
| Plan review                            | Plan mode, plan revisions                          | Claude Code, Antigravity, Cursor: inline comments or editable plan             |
| Diff review                            | VS Code diff, undo, checkpoints                    | Claude Code: accept or reject per change                                       |
| Editor entry points                    | Selection and file menus, `@clawai`                | Claude Code: Fix on errors and failed tests, resolve merge conflicts           |
| Hooks                                  | 4 events                                           | Claude Code: many more, including interrupt and model switch                   |
| Context meter                          | Not found in the panel                             | Claude Code shows context usage                                                |
| Parallel sessions                      | Parallel chats, sub-agents, session worktrees      | Claude Code agent view; Cursor projects with a coordinator; Codex task browser |
| Long-running goals                     | Task plan, run goals, done checks (CLI)            | Claude Code, Cursor, Antigravity: `/goal`                                      |
| Rich output                            | No Mermaid found                                   | Claude Code Mermaid and math; Antigravity artifacts and HTML widgets           |
| Inline Tab completion                  | Not found                                          | Cursor's core feature (not covered by the pages read)                          |
| Cloud agents, mobile app, hosted run   | Handoff and pairing only (backend blocked)         | All four vendors offer some cloud execution                                    |
| Voice                                  | Dictation                                          | Cursor and Antigravity: two-way voice conversation                             |
| Multi-vendor models, compare and judge | Yes                                                | Not seen as a main feature on the pages read                                   |

Our strengths to keep: any vendor's model or a local one, compare and judge, one meter with the web app, zero data
retention, 13 languages with right-to-left, and deny-by-default tool grants.

## Gate before new features

The open security findings from the 1.134.0 audit (permission mode and hooks readable from workspace settings, blind
process approval, MCP approval card, git config guard bypasses, git write scan, PAC `DIRECT` leg) come first. They are
tracked in the 2026-12-05 wave and are not repeated here. Items 1 to 3 below build on those fixes.

## Ranked backlog

| #   | Feature                                  | User value | Security risk | Size |
| --- | ---------------------------------------- | ---------- | ------------- | ---- |
| 1   | Protected write paths                    | High       | Low (reduces) | S    |
| 2   | Approval cards that show the real effect | High       | Low (reduces) | M    |
| 3   | Fix with ClawAI from problems and tests  | High       | Low           | S    |
| 4   | Context meter and per-run token estimate | High       | Low           | S    |
| 5   | Per-change accept and reject             | High       | Medium        | M    |
| 6   | Comment on a plan before it runs         | High       | Low           | M    |
| 7   | Review my changes (local, before push)   | High       | Low           | M    |
| 8   | Resolve merge conflicts                  | Medium     | Medium        | S    |
| 9   | Sandbox on by default, with domain rules | High       | Medium        | L    |
| 10  | Reviewed auto mode                       | High       | High          | L    |
| 11  | Agents overview                          | Medium     | Low           | M    |
| 12  | Goal mode in the panel                   | Medium     | Medium        | M    |
| 13  | More hook events                         | Medium     | Medium        | M    |
| 14  | Suggested project memory                 | Medium     | High          | M    |
| 15  | Browser evidence walkthrough             | Medium     | Medium        | M    |
| 16  | Mermaid and math in answers              | Medium     | Medium        | S    |
| 17  | Code action and CodeLens entry points    | Medium     | Low           | S    |
| 18  | Cron routines and repository triggers    | Medium     | High          | L    |
| 19  | Inline Tab completion                    | High       | Medium        | XL   |

## Items and acceptance criteria

Every item also needs: failing test first, success and failure tests, 12 locales for new text, docs and wiki updated,
and the security pass on every change.

### 1. Protected write paths

Writes to files that can later run code or change the agent's own limits always ask, in every mode.

- Covers at least `.vscode/`, `.devcontainer/`, `.husky/`, `.github/workflows/`, `.clawai/`, `.mcp.json`, git config
  files and package manager config.
- Holds for create, update, delete, rename (either end), notebooks, symlinks and, where detectable, command and shell
  side effects. What cannot be detected is stated in the docs.
- An "Always allow" or allow rule does not skip it. Headless with no approver refuses.
- A repository cannot shorten the list.

### 2. Approval cards that show the real effect

Extends the fixes for findings C and D to every tool.

- Each card shows what will run or be sent: program path, all arguments, folder, environment variable names, target URL
  and method, and body or file data with a way to see all of it.
- Hidden or direction-changing characters are made visible. Secrets are redacted.
- The approval is bound to a fingerprint; a changed call asks again.

### 3. Fix with ClawAI from problems and tests

- A quick fix on any diagnostic, and an action on a failed test, open a run with the message, file and range filled in.
- Diagnostic text is marked as untrusted data. Nothing is applied without the normal approvals.
- Hidden or disabled in untrusted workspaces where a write would be needed.

### 4. Context meter and per-run token estimate

- The composer shows used and total context for the selected model, and what takes the space.
- Unknown window or AUTO routing shows "unknown", never a guessed number.
- Offers compaction at the same threshold the compaction trigger uses. Meets screen reader and right-to-left rules.

### 5. Per-change accept and reject

- Each hunk of a proposed edit can be accepted or rejected; the rest is applied atomically.
- The model is told what was rejected. A file changed since the proposal is refused, not merged by guess.
- Undo and checkpoints restore exactly the applied result.

### 6. Comment on a plan before it runs

- The plan opens as a document; the user comments on lines or edits steps, and the revision goes back to the model.
- Nothing executes until the user approves the final revision. Editing an approved plan revokes the approval.

### 7. Review my changes

- One command reviews uncommitted changes or the branch against its base with read-only sub-agents.
- Findings land in the Problems panel with file, line and severity; each can be dismissed or sent to a fix run.
- Honors `REVIEW.md` as guidance that can narrow focus but never grant a tool. Shows the expected cost first.

### 8. Resolve merge conflicts

- Lists conflicted files, proposes a resolution per conflict with the reason, and applies it as a reviewed edit.
- Never stages, commits or continues a merge or rebase without its own approval.

### 9. Sandbox on by default, with domain rules

- Where a mechanism exists, agent commands run sandboxed by default; writes limited to the workspace, network off.
- A missing mechanism is stated plainly; no silent unconfined fallback.
- Network can be opened per domain, deny wins, private and metadata addresses stay refused.
- Windows: a recorded spike on an OS-level option first, with an ADR. Proof on real Linux, macOS and Docker hosts.

### 10. Reviewed auto mode

A second model reviews actions that would otherwise prompt.

- Opt-in, user-level setting only. The repository cannot enable or configure it.
- Only narrows: deny rules, protected paths, organization floor and secret protection are decided before it.
- Fails closed on error, timeout or unparseable answer. Repeated blocks return to asking.
- The reviewer never sees tool results as instructions. An abuse-case list passes before release; every verdict is
  journaled; the extra cost is shown.

### 11. Agents overview

- One view lists chats, sub-agents, background processes and scheduled runs with state, cost and what waits on the user.
- Stop, open and approve from the list. An approval from the list shows the same full card (item 2).

### 12. Goal mode in the panel

- The user states a goal and user-defined done checks; the run continues until they pass or a budget is spent.
- Turns, time and spend limits are required. The model cannot edit the checks. Stop works at once.

### 13. More hook events

- Adds at least approval-requested, interrupt, before-compaction and sub-agent start and end.
- Hooks come from user settings (after finding B) or an approved plugin only. A hook can block, never allow.

### 14. Suggested project memory

- After a run the agent may suggest a short note; it is saved only when the user accepts the exact text.
- Notes are viewable, editable and deletable; never saved under zero data retention; secrets are refused.
- Content from the web, a pull request or a tool cannot create a note on its own (memory poisoning).

### 15. Browser evidence walkthrough

- After a browser check the run produces one report: steps, screenshots, console and network errors.
- The user can comment on a screenshot or step and send it back. Screenshots follow redaction and retention rules.

### 16. Mermaid and math in answers

- Renders diagrams and math offline, bundled, under the existing content security policy.
- No links, scripts or remote loads from diagram text. "Show source" always available. Bundle size is recorded.

### 17. Code action and CodeLens entry points

- Explain, test and document are offered as code actions; CodeLens is off by default.
- No activation or typing slowdown measured on a large file.

### 18. Cron routines and repository triggers

Backend work (agent-service) comes first; see F099.

- Event payloads are untrusted data. Per-routine secrets and spend limit; signed webhooks; no approval-free writes.

### 19. Inline Tab completion

- Needs a product decision and a fast, cheap completion route in the backend before any client work.
- Off by default; excluded and secret files are never sent; latency target and cost per day agreed and measured.

## Not proposed now

| Item                            | Why                                                         |
| ------------------------------- | ----------------------------------------------------------- |
| JetBrains, desktop app          | Separate products; owner decision recorded as VS Code only  |
| Hosted cloud agents and runners | Blocked on the backend (F095, F098, F100)                   |
| Native mobile app               | Product decision (F097)                                     |
| Two-way voice conversation      | Needs a realtime backend; low value against the items above |
| Agent-built hosted web apps     | A hosting product, not a coding agent feature               |
| Desktop control                 | Already designed in ADR 0010 and tracked as F030            |

## Open questions for the owner

1. Should items 9 and 10 change today's defaults for existing users, or apply to new installs only?
2. Is inline completion (item 19) a product ClawAI wants to price and run?
3. Is a second-model reviewer (item 10) acceptable as extra spend on the user's meter?

## Sources

- Claude Code: [overview](https://code.claude.com/docs/en/overview),
  [VS Code](https://code.claude.com/docs/en/vs-code),
  [permission modes](https://code.claude.com/docs/en/permission-modes),
  [changelog](https://code.claude.com/docs/en/changelog)
- Codex: [IDE extension](https://learn.chatgpt.com/docs/codex/ide),
  [approvals and security](https://learn.chatgpt.com/docs/agent-approvals-security),
  [changelog](https://learn.chatgpt.com/docs/changelog)
- Cursor: [changelog](https://cursor.com/changelog), [release notes](https://cursor.com/docs/release-notes)
- Antigravity: [features](https://antigravity.google/docs/features/),
  [artifacts](https://antigravity.google/docs/artifacts/), [changelog](https://antigravity.google/docs/changelog)
