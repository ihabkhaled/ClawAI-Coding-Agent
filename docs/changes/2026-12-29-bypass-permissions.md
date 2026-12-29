# Bypass permissions, and two approval mode fixes

Release 1.171.0, 2026-12-29. Requested by the owner.

## Why

- Business and product: the owner wants a mode that does the work without stopping to ask.
- Technical: `BYPASS_PERMISSIONS` was only an alias of Autonomous Scoped in the policy code. Auto Edit still asked before applying a reviewed edit, and the Plan approval mode asked to apply one instead of refusing.

## Behaviour

- Bypass permissions runs commands, edits (protected files, external output folders and changes after web text included) and tools without asking. It also answers the second question a tool asks: commit, pull request, database write, elevation, browser origin and changed Git hooks. A desktop action is not one of them: every desktop action still asks.
- One warning when it is switched on, from the selector or the user's own settings (a value already there is asked about when the window opens). Refusing keeps the old mode. Switching it on again after leaving it warns again.
- A badge in the header while it is on, visible without opening a menu.
- Never switched on by a workspace or folder setting. Ruled out by any organization ceiling.
- Still in force: Workspace Trust, secret-path and workspace-boundary denials, every deny of a project or organization policy.
- Still asks: `requireApproval` and rules written in a project or organization policy, connected-app consent, remote-control and scheduled-job approvals, starting a desktop session, sending screenshots and every desktop action.
- Auto Edit applies reviewed edits without asking. Protected files, external output folders and changes after web text still ask.
- Plan refuses final diffs.
- A stored `BYPASS_PERMISSIONS` no longer means Autonomous Scoped. In user settings it reads as Ask until the warning is accepted.

## Review fixes (same release, 2026-12-29)

Before: an unknown organization policy allowed Bypass; the Git check ignored the Plan agent and Bypass recorded trust; Auto Edit deleted and wrote run-less files silently and skipped `requireApproval` outside runs; an organization trust list did not keep Bypass guards on; the Plan agent only blocked commands and edit generation; timeline rows missed some secrets and ignore files; a removed Bypass setting kept its acceptance.

After: see [SECURITY](../SECURITY.md#bypass-permissions). Tests: `tests/unit/approval-findings.test.ts`.

## Security

This mode removes the person from the loop, including after web text enters a conversation, so a hostile page can cause damage, leaks or cost. The warning says so. See [SECURITY](../SECURITY.md#bypass-permissions).

## Tests

Unit: `permission-modes-behaviour`, `permission-policy`, `policy-mutation-kills`, `permission-mode-ceiling`, `protected-final-diff`, `session-control-service`, `configuration-service`, `activation-idle`. The unit suite was run later the same day; not run: `npm run preflight` or the editor lanes.
