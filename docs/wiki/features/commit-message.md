# Write the commit message

> A button in the Source Control title bar fills the message box from the staged change. You check it and commit yourself.

## Why

- Business: item 1 in the [windsurf-cline-others competitor study](../../parity/competitors-2026-12-windsurf-cline-others.md); Devin and Zed offer it.
- Product: a good message takes time, so many commits say "fix". The change itself already holds most of the answer.
- Technical: the staged-diff secret check, the diff filter and the bounded model question all existed already.

## Before and after

- Before: the agent could commit with its own message, but nothing helped a user who commits by hand.
- After: "Write Commit Message" (`clawAI.writeCommitMessage`), in the Source Control title bar and the palette. No setting belongs to it; `clawAI.exclude` and the project ignore file limit what is sent.

## How it works

1. The repository is the one whose button was pressed. From the palette, a list is shown when several are open.
2. `GitAgentService.readCommitChange` reads the staged diff, the last 20 commit subjects (`COMMIT_MAX_SUBJECTS`) and the commitlint
   configuration. When nothing is staged, the user is asked whether to use the changes that are not staged.
3. `src/core/commit-message.ts` checks for secrets, drops what may not be sent, and shares a fixed budget (60,000 characters, `COMMIT_DIFF_BUDGET` in `src/core/commit-message.constants.ts`) between the
   files so that one generated file cannot push the others out.
4. Text already in the box is used as a hint, and replaced only after a yes. The model gets one question.
5. The message goes into that repository's box, with **Undo** on the notification.

It never stages and never commits.

## How it fails

- When files were cut, left out or only named, the notification gives the number of files read in full.
- An answer that is not the expected JSON, a model error or a cancel leaves the box as it was.
- Text typed while the model was working is kept; the new message is offered instead.
- Undo does not overwrite a message that was edited after it was written.

## Security

- Nothing is sent when any line of the diff, or the typed text, looks like a credential. Removed and unchanged lines count
  too, and so do files that would not have been sent.
- Files with a credential-like name, and files matched by `clawAI.exclude` or `<workspace>/.clawai/ignore`, are never sent.
- Repository text is untrusted: it travels as JSON with `<` escaped, so it cannot close its data block. It can still
  influence the wording, which is why the user reads the message before committing.
- The commitlint configuration is read as text from the Git index. It is never run.
- Trailers that speak for a person (`Signed-off-by`, `Co-authored-by` and similar) are removed from the answer.
- Only repositories that hold, or lie in, an open workspace folder are read. Nothing runs in an untrusted workspace.

## Not verified

- Unit tests exist (below). Not tried in a real VS Code window, with a real model, or against a real repository.

## Tests and code

- Code: `src/core/commit-message.ts`, `src/core/commit-message.constants.ts`, `src/infrastructure/commit-change-reader.ts`, `src/services/git-agent-service.ts`.
- Unit tests in `tests/unit/`: `commit-message.test.ts`, `commit-message-feature.test.ts`, `git-agent-service.commit-change.test.ts`.

## Review when

- `clawAI.writeCommitMessage` is renamed or a budget in `src/core/commit-message.constants.ts` changes.
- The secret check or the list of removed trailers changes.

Last verified: 2026-12-24 against version 1.148.0.
