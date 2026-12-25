# 2026-12-24: git under the command sandbox

**Question:** git runs on your computer, in a folder that sandboxed commands can write. Can a command plant something
there that then runs outside the sandbox?

**Answer:** yes: hooks (also through `core.hooksPath`), a folder remote's hooks, and in the editor, which trusts the
workspace, config that names a program. Real git, throwaway repositories: `tests/unit/git-planted-by-sandbox.test.ts`
and `tests/unit/git-agent-hook-guard.test.ts`.

**Before:** the editor's commit and the command line's `git-write` ran whatever the repository held at that moment.

**After:** what git could run is recorded before the first sandboxed command. Unchanged hooks, husky included, run as
before. A difference is put to you in the editor, naming the files (no yes, no git), and is refused on the command
line. Without a sandbox nothing changes on the command line.

**Why a fingerprint, not refusing every hook:** refusing would stop commits in every repository with hooks, and the
agent never skips a repository's checks.

**Second pass, same day: every other git call.** Only commits and git writes compared with the record. In the editor,
panel reads, CI watch, worktrees and the plain command runner still ran a filter a sandboxed command had configured,
also one in a submodule. A `core.worktree` or a replaced `.git` made the write-scope revert write outside the
workspace. `gh` starts git itself and ran a planted `core.fsmonitor`. Now one gate in front of every git and `gh` start
refuses (the editor's command runner asks first). Hooks alone do not stop a read, which runs none. Why there: one place
that no new caller can forget. Tests, red before: `tests/unit/git-planted-host-calls.test.ts`.

**Third pass, same day: files that unchanged hooks run.** A sandboxed command could edit a lint script of the project, or the
`lint` script in `package.json`, that an untouched hook starts, and it then ran outside the sandbox at the next commit.
Before: only hooks, husky's own scripts and settings were compared. After: before an operation that runs hooks, also
the repository scripts the hooks name, the `package.json` scripts they start, and the lint-staged and lefthook settings.

Why these and no more: each script's own text and each started package script is fingerprinted, not the whole
`package.json`, and data files a hook only mentions are left out, so a version bump, a new dependency or a changelog
entry raises nothing. Reads and `add` run none of them, so they are not held up. Cost accepted: a script you changed
yourself (or pulled) is reported once in the editor, and refused on the command line until you delete the record.
Tests, red before: `tests/unit/git-hook-references.test.ts`.

**Cannot be known:** what a named script itself calls or reads (scripts calling scripts, the sources a linter or a test
run loads), names built from shell variables, another package's scripts (`--prefix`, `-w`, `cd`), `run-s` and
`concurrently` shorthands, installed tools, and nested lint-staged settings in subfolders.

**Not covered:** those; a command still running between the check and git; the
editor's built-in Git extension; `clawai orchestrate`, which has no sandbox.
