# Permission modes and approvals

> You choose how much the agent may do without asking; an organization can only make that stricter, never looser.

## Business why

- A coding agent that can run commands and edit files is only acceptable to a company if control is explicit. [PRODUCT](../../PRODUCT.md) non-goal: "autonomous terminal, Git commit, push, deployment, or shell execution" without approval, and "silently applying generated edits".
- The organization ceiling lets an admin of a ClawAI organization set a floor for every member ([ADR 0003](../../adr/0003-permission-modes-under-an-organization-ceiling.md), F052).
- A false label cost trust: the old "Enterprise Locked" mode "advertised an organizational lock that did not exist" (ADR 0003). The fix is a business-honesty decision.
- _Unknown - ask the owner and record the answer._ (Which customers asked for the ceiling, and its sales value, is not recorded.)

## Product why

- Problem: users need to trade speed against safety per task, and organizations need a hard limit.
- Users: individual developers; organization admins; CI authors using `--permission-mode`.
- How it shows up:
  - A composer **Approval** selector (options Plan, Ask for Approval, Auto Edit, Autonomous Scoped and Strict; `src/webview/chat-composer-markup.ts`). The setting `clawAI.permissionMode` (resource scope, default `ASK`) takes `PLAN`, `ASK`, `AUTO_EDIT`, `AUTONOMOUS_SCOPED` and `ENTERPRISE_LOCKED` (shown as Strict) ([ADR 0003](../../adr/0003-permission-modes-under-an-organization-ceiling.md)). A pick in the selector is stored on this computer for the workspace; a workspace setting can only make the mode stricter.
  - Approval queue inside the workbench, a Needs You view with a badge (1.22.0), notifications when a run needs you (F023), structured questions with 2 to 4 options (`runtime.ask`, F016).
  - Project rules in '.clawai/policies/policy.json' (F049) and organization rules and trust lists served by the backend (F053).
  - A generated matrix of every operation and decision: [PERMISSION_MATRIX](../../PERMISSION_MATRIX.md) (304 operations in the file generated for 1.148.0; `npm run permissions:matrix` rebuilds it).
- Acceptance criteria found: after 1.88.0 "Strict asks for every action every time and never reuses an earlier yes. Plan can still read your workspace for context while refusing every edit and command." Approvals are strict: "only a real 'yes' approves. Anything else counts as 'no'" (1.92.0). A deny rule always wins (1.85.0).

## How it works

- Modes ranked by what they permit: Plan < Strict < Ask < Auto Edit < Autonomous Scoped. Wire value of Strict stays `ENTERPRISE_LOCKED`.
- The organization policy (`GET /agent/organizations/policy/effective`, `src/backend/organization-policy-client.ts`) carries `minimumPermissionMode`, `rules`, `trust`, `mcpServers`. `RuntimePolicyV2Adapter` (`src/services/runtime-policy-v2-adapter.ts`) clamps the configured mode to the ceiling on every tool call; selection also clamps first (`src/services/session-control-service.ts`, `src/core/organization-permission-floor.ts`). The organization cannot name Strict as its ceiling.
- Decision engine: `src/core/policy-v2.ts`, `src/core/policy-rule-match.ts`, `src/core/policy-grants.ts`, `src/services/runtime-tool-router.ts`, `src/core/approval-broker.ts`. Risk classes R0 to R4; effects such as `read`, `local-mutation`, `network-write`, `publication`.
- Rails: untrusted workspace is denied for every operation in every mode (`WORKSPACE_UNTRUSTED`); elevation, production and destructive effects are hard-denied in Strict; R4 rails turn project and organization denies into denies, not questions.
- Full (Autonomous Scoped) "runs routine work without asking: workspace edits and `workspace.command.run`", still asks for commit, push, delete and MCP calls, and does not widen where a tool may write. A path outside the workspace is refused before the policy is consulted ([PERMISSION_MATRIX](../../PERMISSION_MATRIX.md)).
- `policy.json`: rules match `tool`, `operation`, `pathGlob`, `commandGlob`, `domainGlob`; outcomes are `ask` or `deny`, never `allow`; a `deny` beats an `ask`; globs, not regular expressions.
- Hooks (F078) run after policy allows a call, never instead of it. Plugin hooks need approval bound to a digest of their commands (ADR 0007).
- Approval scope binds account, backend, workspace, target, policy epoch, exact effect and expiry; changing any invalidates pending authority ([RUNTIME_ONBOARDING](../../RUNTIME_ONBOARDING.md)).
- Headless/SDK: tool permission table (`src/sdk/tool-permission-table.ts`), modes `plan`, `ask`, `accept-edits`, `autonomous-scoped`, `strict` ([TOOLS](../../TOOLS.md)). Bare tool names match every operation (1.88.0). Choosing a mode never switches a new tool on (1.96.0).
- Approval memory: Manual mode stores only a boolean grant per workspace; it never weakens trust or secret exclusions ([SECURITY](../../SECURITY.md)).

## Decisions

- ADR 0003: modes belong to the user; the organization policy is a ceiling no mode can exceed. "Enterprise Locked" renamed Strict in UI only, no migration. Alternative rejected: leaving the misleading label; removing the mode.
- After text from the web enters a conversation, writes and commands are asked in every mode, in the editor, the command line and the SDK; with nobody to ask they are refused (2026-12-24, [SECURITY](../../SECURITY.md#text-from-the-web)).
- Strict sits between Plan and Ask; legacy aliases `MANUAL`, `EDIT_AUTOMATICALLY`, `BYPASS_PERMISSIONS` rank with the mode they mean.
- ADR 0007: workspace plugins off by default, hooks approved per digest, plugin fetches refuse private addresses, git neutralised for plugin clones, failure closed.
- Failing open is allowed for exactly one endpoint, the organization policy, because it can only tighten ([SECURITY](../../SECURITY.md)).
- Project config may only tighten, because "a repository that could write `allow` would be a repository that grants itself permissions by being cloned" ([CLAWAI_FOLDER_SPEC](../../CLAWAI_FOLDER_SPEC.md)).
- Computing the matrix from the real adapter, not restating it, exposed four defects: Strict auto-allowed R0 to R2, Plan turned R4 into a question, R4 rail demoted denies to questions, unclassified operations defaulted to read (ADR 0003 addendum).
- 1.89.0 corrected 1.88.0: Autonomous Scoped never asked before commands, and a write outside the workspace is refused, not asked about.

## History

- 2026-07-28: agent modes and permission controls (0.2.0); move approvals into the workbench (0.4.0).
- 2026-08-01: reviewed external output folders (0.16).
- 2026-09-09: project permission rules (0.75.0); organization policy enforced; model allowlist and permission floor (0.81.0, 0.82.0).
- 2026-09-10: policy domain rules (1.19.0); Needs You view (1.22.0).
- 2026-09-29: ADR 0003 accepted.
- 2026-09-30: Plan mode refuses deletions, Strict asks before running, a deny always wins (1.85.0); ADR 0007.
- 2026-10-01: approval choices do what their names say (1.88.0); correction (1.89.0); strict approvals (1.92.0).
- 2026-10-02: everything that can reach a website, run a script or start another agent is asked about in every mode (1.99.0).

## Change 2026-12-05: repository settings only narrow

- Business why: opening someone else's repository must not hand it the user's rights.
- Product why: the selected mode must be the mode that runs, and a card must show what is approved.
- Technical why: `get` merges workspace files into user settings, and the selector wrote into those files.
- Before: '.vscode/settings.json' could set an autonomous mode with no confirmation; an "ask" could take a change out of Plan; process cards hid the program.
- After: the mode is the selector choice (`workspaceState`) or `globalValue`; workspace and folder values only narrow, with a warning when they hold a choice back. Plan mode, local-only and privacy routing and exclusions follow the same rule. Plan denies before any ask. New refusals: `APPROVAL_NOT_SHOWABLE`, `COMMAND_TOO_LONG_FOR_RULES`.
- Rejected: migrating old workspace values (a repository's file cannot be told apart from the old selector's).
- Consequence: earlier selector picks in '.vscode/settings.json' now only limit.
- Tests: `tests/unit/repository-settings-boundary.test.ts`, `tests/unit/review-fixes.test.ts`, `tests/unit/configuration-service.test.ts`. The first new tests failed before the fix partly because the store function did not exist yet, so not every behaviour was reproduced separately.
- Requested by the owner (coding agent wave, 2026-12-05). Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Change 2026-12-23: every approval card shows the real effect

- Business why: a yes only protects a company if the person could see what they said yes to.
- Product why: in 1.140.0 only process and MCP cards showed everything. A web request hid its body, a database write showed only a hash, a long diff was cut.
- Technical why: one pure module, `src/core/approval-card.ts`, writes every argument of any tool, so a new tool cannot be forgotten.
- Before: a purpose, a host or path and at most the command. After: the host contacted, every argument by name (program, folder, variables, headers, body, statement, typed text), the fixed command behind an SSH operation, the page a browser action acts on, and a fingerprint of the arguments.
- Hidden, zero-width and direction-changing characters are spelled out (`\u{202e}`), long padding is counted, and several lines are barred so they cannot pose as another field.
- Too long for the card: the full text opens in a read-only document (`src/services/runtime-approval-document.ts`) and the card says so. It closes after the answer.
- How it fails: closed. If that document cannot open, the call is refused.
- Security: secrets are hidden by the shared redactor. In text that is run (shell, commands, containers, databases, services), a hidden part that could itself run refuses the call; a computed value such as `$(...)` is shown. So a password written into a script together with `;` or `|` is refused: pass it in a file or a variable.
- Binding: a changed call never uses an earlier yes. A commit reads the staged diff again after the yes and refuses if it changed or could not be read whole. The receipt format has an optional `argumentHash`.
- Not verified: tests were written but not run by the author; no real editor window. The SSH card shows the name from the user's inventory, not its address. A page may move after it was last seen.
- Tests: `tests/unit/approval-card.test.ts`, `tests/unit/runtime-approval-document.test.ts`, `tests/unit/git-agent-service.fresh-repository.test.ts`, `tests/unit/browser-coordinate-operations.test.ts`.

## Change 2026-12-29 and 2026-12-30: Bypass, Auto, and fewer cards

- Business why: paid media is never made without a yes.
- Product why: one selector (Manual, Strict, Accept edits, Plan, Auto, Bypass permissions); fewer cards.
- Before: five modes, one of them named Autonomous Scoped; every read asked in Ask mode.
- After: see [ADR 0025](../../adr/0025-bypass-permissions-is-a-user-only-mode-under-the-organization-ceiling.md) and
  [ADR 0027](../../adr/0027-approvals-ask-less-and-paid-media-always-asks.md). The sections above describe 1.148.0
  where they differ.

## Change 2026-12-31: Bypass asks before destructive commands and deletes

- Owner decision of 30 December 2026: Bypass stays fast but confirms deletes and admin actions.
- Commands that read as deleting or raising rights, and edits that delete a file, are put to the person
  ([change record](../../changes/2026-12-31-bypass-delete-older-path.md)). Code: `src/core/destructive-command*.ts`.
- It is text detection, not a sandbox: what a script file or a variable does is not seen.
- Tests: `tests/unit/destructive-command.test.ts`, `bypass-destructive-command`, `bypass-delete-asks`.
- 2026-12-31, later: package and extension removals (`npm uninstall`, `pip uninstall`, `cargo remove` and the like) and
  hosted-data resets ask too. Before: only `npm unpublish` of the npm forms did. Why: the owner's decision that Bypass
  confirms destructive actions, and a removal changes the project without a question. `kill`, `chmod`, `truncate` and
  redirects still do not ask (open owner question). Test: `tests/unit/bypass-package-removal.test.ts`.

## Tests and evidence

- `tests/unit/permission-matrix.test.ts`: asserts invariants and that [PERMISSION_MATRIX](../../PERMISSION_MATRIX.md) is current. `permission-mode-ceiling`, `organization-permission-floor`, `organization-trust`, `session-control-service`.
- `tests/unit/policy-v2-rules.test.ts`, `policy-mutation-kills`, `permission-policy`, `runtime-policy-v2-adapter*.test.ts` (including `.trust`), `tool-permissions`, `tool-permission-drift`, `tool-permission-editor-agreement`, `tool-permission-live-toolkit`, `new-tools-permission-matrix`, `sdk-permission-policy-modes`.
- `tests/unit/approval-broker.test.ts`, `workspace-approval-memory`, `workspace-mutation-gate`, `user-question`, `agent-attention`, `plugin-hook-approval`, `lifecycle-hook*`.
- Playwright: `tests/playwright/queued-approval.e2e.ts`, `tests/playwright/question.e2e.ts`.
- Live proof: not stated for organization ceilings against a live organization. 1.84.0 notes the 2026-09-30 backend routes "are not covered by any lane in this repository against a live backend" ([TESTING](../../TESTING.md)).

## Known gaps and risks

- ADR 0007 is now marked accepted, its defaults shipped in 1.85.0 ([ADR 0007](../../adr/0007-secure-by-default-plugins-hooks-network.md)); the [ROADMAP](../../ROADMAP.md) still calls it in progress, which is stale.
-
- Organization marketplaces: the server serves `allowedPluginMarketplaces` (F081, ClawAI ADR-235), not checked in production; no web screen sets it.
- The automatic risk classifier (F045) matches operation names with patterns and has no learned or configured override. Project rules in `policy.json` use globs and are separate.
- Commands are not sandboxed unless `clawAI.commandSandbox.mode` is set.

## Open questions

- GAP: Should an organization be able to name Strict as its ceiling?
- GAP: Who decided the default mode, and is it the same for new users?
- Answered by the code: ADR 0007 is accepted and landed in 1.85.0.
- GAP: Time-box or expiry for "Always allow in this workspace" is not documented.

## Review when

- `clawAI.permissionMode`, a mode's rank in `src/core/organization-permission-floor.ts` or the organization policy shape changes.
- `npm run permissions:matrix` changes the operation count, or a new tool or approval card is added.

Last verified: 2026-12-24 against version 1.148.0.
