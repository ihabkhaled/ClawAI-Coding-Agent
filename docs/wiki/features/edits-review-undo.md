# Edits, review diff and undo

> The agent proposes file changes; you see the diff, approve it, and can undo it.

## Business why

- [PRODUCT](../../PRODUCT.md): "no file changes without trust, validation, preview, and explicit approval", and users "need coding-agent edits that remain reviewable and reversible". Non-goal: "silently applying generated edits".
- This is the trust feature that lets a company allow an AI agent near its repository.
- [SECURITY](../../SECURITY.md), Residual risks: "Approved generated code can still be incorrect. Users must review diffs and run their repository gates."
- _Unknown - ask the owner and record the answer._ (No document says what the review step is worth in adoption or churn.)

## Product why

- Problem: model edits can be wrong or dangerous; the user must see them first and be able to roll back.
- Users: every developer using the agent; teams that want routine edits to run without prompts (Auto Edit, Autonomous Scoped).
- How it shows up:
  - A diff preview with a **Review changes** action; the right-hand pane is an editable draft (F056, 0.93.0) and corrections are folded back into the plan.
  - **Undo ClawAI's Last Edit (One Step)** (`clawAI.undoLastEdit`): each run takes back one applied change, up to twenty deep, session scoped. **Create Checkpoint** (`clawAI.createCheckpoint`) and **Restore a Saved Checkpoint…** (`clawAI.restoreCheckpoint`) (1.18.0). **Go Back to an Earlier Message…** (`clawAI.rewindConversation`) rewinds the conversation to an earlier message (see [Long sessions and recovery](long-sessions-recovery.md)).
  - `clawAI.autosave` (`off` by default, or `before-edit`; resource scope) (F058, 0.92.0).
  - Notebook edits by cell (1.16.0, F018). External output folders by explicit grant (0.16).
  - Autosave, approval memory: in Manual mode the first routine prompt offers **Always allow in this workspace**.
- Acceptance criteria: a review goes stale if the file changed after review and a new review is required; a failed code restore leaves the conversation untouched (F057).

## How it works

- Pipeline ([ARCHITECTURE](../../ARCHITECTURE.md), Edit workflow pipeline):
  1. Freeze the workspace root and stage before/after previews from the live buffer without opening files.
  2. Offer **Review changes** and request approval in the workbench when required.
  3. Re-check Workspace Trust, canonical path containment and the reviewed before-state.
  4. Reject a stale review, or apply one atomic `WorkspaceEdit`.
  5. Run validated commands in a visible, cancellable task terminal.
  6. Offer a session undo up to twenty applied changes deep (`MAX_UNDO_DEPTH = 20` in `src/services/file-transaction-service.ts`).
- Plan limits: at most 50 files (`src/core/edit-plan.ts`) and 1 MB per file; absolute paths, traversal, VCS metadata, env files and credential-like targets are rejected ([SECURITY](../../SECURITY.md)).
- Agent runs write through the file transaction: `src/core/file-transaction.ts`, `src/core/file-transaction-flat.ts`, `src/core/file-transaction-encoding.ts`, `src/services/file-transaction-service.ts`, `src/infrastructure/vscode-file-transaction-adapter.ts`, `src/infrastructure/vscode-workspace-edit-adapter.ts`.
- Older edit-plan flow: `src/core/edit-plan.ts`, `src/services/safe-edit-service.ts`, `src/services/safe-edit-confirmation.ts`, `src/core/preview-edits.ts`, `src/views/diff-preview-provider.ts`, `src/views/preview-draft-file-system.ts`.
- Checkpoints: `src/core/checkpoint.ts`, `src/services/checkpoint-store.ts`, `src/services/workspace-checkpoints.ts`. A checkpoint records the newest message; restore offers code, conversation or both, code first.
- Autosave only saves files the transaction already names, and only before the preview snapshot (F058).
- External output folders allow create and update only: no model context, no host commands, no delete, no automatic undo, and every external diff needs explicit approval, even in Full Access ([SECURITY](../../SECURITY.md)).
- A generated edit plan that deletes a file asks first in every mode that can apply it, Bypass included (2026-12-31, [change record](../../changes/2026-12-31-bypass-delete-older-path.md)).
- Write scope (headless, 1.92.0): covers `.git`, Windows alternate data streams and whole-folder renames, and checks for stray files in `.git` and beside the workspace after commands.
- Editor entry points: "Explain", "Generate tests" and "Document" are offered as code actions on any file
  (`src/services/register-code-actions.ts`) and, off by default, as CodeLens above the first line
  (`src/services/register-code-lens.ts`, setting `clawAI.codeLensEnabled`, default `false`). Both only ever dispatch to the already-contributed
  `clawAI.askSelection` / `clawAI.generateTests` / `clawAI.generateDocs` commands, so they add no new approval
  surface of their own — the run they start goes through the same edit pipeline as the command palette entry.

## Keep or reject each change

- What: when a file edit waits for approval, the approval card lists every separate change with its own **Accept** and **Reject**, plus **Accept all** and **Reject all**. **Approve** writes the accepted ones in one atomic edit. Everything starts accepted.
- Why: one wrong block used to cost the whole proposal, or a manual repair afterwards. Business: a stricter review with less rework. Product: approve the good part now. Technical: the same confirmation, trust check, transaction and undo as before.
- Before: all or nothing, or retyping the right-hand pane. After: per change, and hand corrections still work.
- How: `src/core/edit-hunks.ts` (line diff and exact rebuild), `src/core/edit-review.ts` (changes, renames, what is left to write), `src/services/hunk-review-board.ts` (the open decisions), `src/services/safe-edit-service-review.ts` (plan and review after the decisions), `src/services/features/hunk-review-feature.ts` and `media/extras/hunk-review.js` (the list).
- Units: one block of lines in an updated file; a whole new or deleted file; a rename (a deletion plus a creation sharing half their lines), which is always decided as one so content cannot be lost.
- Line endings: a proposal takes its file's own endings before review. An LF proposal for a CRLF file used to differ on every line, and its undo was refused.
- The model is told: the note goes in front of the next message of the same thread, with the path, line and the model's own proposed lines, never the file's original text.
- How it fails: a file that changed since the proposal is refused and nothing is written (this now also covers edits corrected by hand, which used to be re-read and written over). If you corrected by hand the very change you rejected, nothing is written and you are asked to review again. All rejected means nothing is written and the plan's commands do not run.
- Limits (`src/core/edit-hunks.constants.ts`): a file with more than 100 separate changes, or over 1,000 differing lines in one region, is one change; a review lists at most 300; a rename needs at least half of the lines shared. The card shows 24 lines a change (`src/services/features/hunk-review-messages.constants.ts`), the diff shows all.
- Security: the list writes nothing and approves nothing; messages are checked with zod; paths and file text are added as text only; decisions for a finished review are ignored.
- Not covered: tool calls of an agent run (Runtime V2) are approved through the effect policy, not through this confirmation, so they have no change list. When the mode applies edits without asking, there is no card and no list.
- Not verified: nothing was run when this was written, neither the tests nor a real editor.

## Decisions

- One atomic `WorkspaceEdit` instead of per-file writes, so a batch is all-or-nothing.
- Preview reads unsaved editor content and apply compares the live before-state with the reviewed one (drift fails closed). Autosave `before-edit` is opt-in because saving between preview and apply would trip the very drift check it resolves (F058).
- Editable diff takes only content; path, operation and root stay as approved, "so an edit cannot turn an update into a delete" (F056).
- Notebook edits go through the same transaction so they get the same preview, approval and undo (F018).
- Patch hunks are matched against the document's own line endings (2026-08-09).
- Edits are saved as part of the change, after a release where the file on disk stayed unchanged while the editor showed new text (1.72.0).
- `.gitattributes` forces `eol=lf`; mass-rewriting CRLF is not allowed ([TESTING](../../TESTING.md)).

## History

- 2026-07-27: reviewed atomic edit workflows with undo shipped in 0.1 ([ROADMAP](../../ROADMAP.md)).
- 2026-07-28: edit plans repaired when malformed; files created with atomic contents; execute coding prompts as approved workspace edits (0.3.0).
- 2026-08-01: grant reviewed external output folders (0.16).
- 2026-08-09: patch hunks match the document's line endings; file operations documented in the tool catalog.
- 2026-08-20: guard explicit small patches from file replacement; files over 100 lines can be written.
- 2026-09-09: undo more than the last change; autosave policy (0.92.0); correct the proposal in the diff (0.93.0).
- 2026-09-10: notebook cell editing (1.16.0); named code checkpoints (1.18.0).
- 2026-09-29: release transactions that can no longer be undone; NUL-byte fix; undo history no longer grows in memory (1.80.0).
- 2026-10-01: harden write scope and git guards (1.92.0).
- 2026-10-02: creating a folder works (it used to fail with "VS Code rejected the file transaction") (1.95.0).
- 2026-12-05: "Explain", "Generate tests" and "Document" code actions on every file; CodeLens for the same three, off by default (feature backlog item 17).
- 1.72.0 (exact date not in the history file): an agent's edit could leave the file on disk unchanged while the editor showed the new text; edits are now saved as part of the change.

## Tests and evidence

- `tests/unit/edit-plan.test.ts`, `preview-edits.test.ts`, `safe-edit-service.test.ts`, `safe-edit-confirmation.test.ts`: plan validation, preview, confirmation.
- `tests/unit/file-transaction-*.test.ts` (encoding, flat, line endings, undo stack), `vscode-file-transaction-adapter-*`, `vscode-workspace-edit-adapter*` (commands, undo): transaction and undo behaviour.
- `tests/unit/checkpoint.test.ts`, `checkpoint-store.test.ts`, `autosave-policy.test.ts`, `external-output-*.test.ts`, `notebook-*.test.ts`, `workspace-approval-memory.test.ts`, `workspace-mutation-gate.test.ts`.
- `tests/unit/edit-hunks.test.ts`, `edit-review.test.ts`, `hunk-review-board.test.ts`, `hunk-review-feature.test.ts`, `safe-edit-service-hunks.test.ts`: the per-change list.
- `tests/unit/write-scope-*.test.ts`: scope, glob, hardening, command and tools.
- Playwright: `tests/playwright/rewind.e2e.ts`, `tests/playwright/queued-approval.e2e.ts`. Real VS Code: `tests/extension-host/real-tools.cjs` ("run the coding tools for real in VS Code", 2026-09-19).
- Live proof: `npm run check:live` is "the only lane proving the agent codes" ([TESTING](../../TESTING.md)). Notebook cell execution is "unit-tested against a mocked host only" (F019).

## Known gaps and risks

- Undo is session scoped and 20 deep; it stops when the workspace folder changes. External roots do not take part in automatic undo.
- Commands the agent runs "are still not sandboxed" unless a sandbox is configured (1.92.0 note).
- Overlapping edits by parallel agents are prevented only by disjoint write scopes or worktree isolation (see the agent team page).

## Open questions

- Why is the undo depth 20? The source only says the stack is bounded because each entry holds the bytes it would restore (`src/services/file-transaction-service.ts`). _Unknown - ask the owner and record the answer._ (why twenty and not another number.)
- GAP: Are undo and checkpoints expected to survive an editor restart?
- GAP: Who requested editable diffs, and was a read-only diff considered?
- GAP: Is there a retention rule for checkpoints?

Commands and settings of this feature are listed in the [commands reference](commands-reference.md) and [settings reference](settings-reference.md).

## Review when

- A command or setting of this feature (`clawAI.autosave`, `clawAI.codeLensEnabled`, the undo and checkpoint commands) is added, renamed or changes its default.
- `MAX_UNDO_DEPTH` or a limit in `src/core/edit-hunks.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
