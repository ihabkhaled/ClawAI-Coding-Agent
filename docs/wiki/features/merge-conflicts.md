# Resolve merge conflicts

> One command proposes a resolution for each Git merge conflict, says why, and applies it only after you review it.

## Why

- Business: backlog item 8 in [the feature backlog](../../plans/2026-12-05-feature-backlog.md); a competitor offers it.
- Product: a conflict means reading two versions and writing a third by hand. The command drafts the third version.
- Technical: the parser and the service existed since 2026-12-05, but nothing called them.

## Before and after

- Before: no command. The user resolved conflicts by hand or asked for them in chat.
- After: **Resolve Merge Conflicts** (`clawAI.resolveMergeConflicts`) in the command palette. There is no setting for it.

## How it works

1. `GitAgentService` lists unmerged files with its read-only `conflicts` operation. The paths are now relative to the
   workspace folder (`--relative`), so a folder inside a larger repository works.
2. Each file is read through the workspace-guarded file adapter and split into conflicts (`src/core/merge-conflict.ts`).
3. Each conflict is one model question on the user's own meter (`src/core/merge-conflict-prompt.ts`). The answer must be
   strict JSON: the text, a reason and a confidence.
4. The reasons are shown first. Then `SafeEditService.previewAndApply` runs the normal edit approval.
5. The user saves, stages and continues the merge. The command never stages, commits or continues a merge or rebase.

Limits for one run (`src/core/merge-conflict.constants.ts`): 20 files, 60 conflicts, 2 MB a file, 50 conflicts a file, 24,000 characters a conflict, 90,000 characters in one question.

## How it fails

- A file is resolved whole or not at all. Files left alone are listed with the reason.
- An answer that is not the expected JSON, or still holds conflict markers, means "needs a manual resolution".
- A file edited while the model was working is skipped, not overwritten.
- Cancel stops before the next question and changes nothing. A model error ends the run and changes nothing.
- A conflict with no markers (one side deleted the file) is listed for the user to decide.

## Security

- Repository text is untrusted: it travels as JSON with `<` escaped, so it cannot close its data block.
- Never sent: protected or escaping paths, files matched by `clawAI.exclude` or `<workspace>/.clawai/ignore`, binary files, and any
  file with a conflict that looks like it holds a credential or invisible characters.
- Nothing runs in an untrusted workspace.
- In Autonomous Scoped mode the edit approval is automatic, so the reasons dialog is the only question asked.

## Not verified

- Unit tests exist but were not re-run for this page.
- Not tried against a real merge, a real model or a real VS Code window.
- The model sees only the conflict, not the code around it.

Tests: `tests/unit/merge-conflict.test.ts`, `merge-conflict-prompt.test.ts`, `merge-conflict-service.test.ts`,
`merge-conflicts-feature.test.ts`.

## Where the code and tests are

- Code: `src/core/merge-conflict.ts`, `src/core/merge-conflict-prompt.ts`, `src/core/merge-conflict-paths.ts`, `src/core/merge-conflict.constants.ts`, and the feature under `src/services/` (`merge-conflict-service`, `features/merge-conflicts-feature`).
- Tests (in `tests/unit/`): `merge-conflict.test.ts`, `merge-conflict-prompt.test.ts`, `merge-conflict-service.test.ts`, `merge-conflicts-feature.test.ts`, `g2-merge-conflict-count.test.ts`.
- Lists of all commands and settings: [commands reference](commands-reference.md), [settings reference](settings-reference.md).

## Review when

- `clawAI.resolveMergeConflicts` is renamed, or a setting for it is added.
- A limit in `src/core/merge-conflict.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
