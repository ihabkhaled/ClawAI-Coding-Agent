# 0024. Private files keep the agent's own file tools away, and say what they cannot stop

Status: accepted, 2026-12-23 (1.147.0).

## Why

- **Business:** a person who writes an ignore file expects it to work everywhere; one tool that ignores it can cost the permission to
  open a client's repository ([private-files](../wiki/features/private-files.md)).
- **Product:** one list, `.clawai/ignore`, plus the files other tools already use, so nobody writes the same rule twice.
- **Technical:** the lists were honoured only where context was gathered for a message; the tools the agent calls itself went around them.

## Decisions

1. **Files listed in `.clawai/ignore`, `.cursorignore`, `.aiexclude`, `.codeiumignore`, `.clineignore`, `.geminiignore` or `clawAI.exclude`
   are never opened, searched, listed, changed or sent by ClawAI's own file tools**, in the editor, the command line and the SDK.
2. **A terminal command can still read them.** The docs and the README say so; the command sandbox is the protection there.
3. **The ignore files are themselves protected files** ([ADR 0019](0019-approvals-show-the-real-effect-and-protected-files-always-ask.md)).
4. **Automatic pull request review no longer sends excluded files or private keys** (fixed in 1.147.0).

## Consequences

- Tests: `tests/unit/private-files-guard.test.ts`, `tests/unit/private-files-sdk.test.ts`, `tests/unit/vscode-filesystem-private-files.test.ts`.
