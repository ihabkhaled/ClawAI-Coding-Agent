# Bypass permissions asks before deletes and administrator commands

Date: 2026-12-31. Asked by: the owner. On 30 December 2026 the owner picked "Ask for destructive ones (Recommended) -
Bypass stays fast but confirms deletes and admin actions."

## Before

The [30 December change](2026-12-30-bypass-still-asks.md) asked for operations classed destructive, administrator or
production. A command is classed by its tool, not by its words, so `rm -rf`, `sudo`, `git reset --hard` or a forced
push ran unasked under Bypass. The older edit path (`src/core/permission-policy.ts`) also applied a generated plan that
deleted a file with no card.

## After

- Under Bypass, a command, script, typed process input, container command, service command, database statement or git
  push that reads as deleting or raising rights is put to the person (`R4_APPROVAL_REQUIRED`), and refused while
  nobody is there. Ordinary commands run unasked, as before. Other modes are unchanged.
- The same reading covers the planned command lines of the older path.
- On the older path any change that deletes a file asks, protected and other-folder files included. Such a change is
  now always named `deleteFinalDiff`, so it shows the delete card.

The list is in `src/core/destructive-command.constants.ts`: POSIX, Windows and PowerShell deletes and disk tools,
`sudo`, `runas` and the like, work-discarding git commands, destructive SQL, and common destructive forms of docker,
kubectl, terraform and similar. It is read through chaining, quotes, `bash -c`, `cmd /c`, `powershell -Command`,
`$(...)` and wrappers such as `xargs` and `env`.

## This is not a sandbox

It reads text, so it can be passed. Not seen: what a script file or a package script does, a program held in a
variable or an alias, a program nobody listed, text built or decoded at run time (an encoded PowerShell command and a
shell fed from a pipe are asked about), an HTTP or connected-app (MCP) call that deletes, and a database migration
file. It also asks some harmless commands, such as a wrapper passing the word `rm` to another program. Workspace
Trust, policy denials and the command sandbox are the boundaries; this is a second look before the obvious damage.

## Why

- Business and product: Bypass should stay fast, but not destroy unseen.
- Technical: a pure function in `src/core`, so it needs no shell and runs for both paths. A real shell parser per
  dialect was not chosen: it would still not see into scripts.

## Tests

`tests/unit/destructive-command.test.ts` (asked, evasions, ordinary, known blind spots, hostile length),
`tests/unit/bypass-destructive-command.test.ts`, `tests/unit/bypass-delete-asks.test.ts`,
`tests/unit/approval-findings.test.ts`.
