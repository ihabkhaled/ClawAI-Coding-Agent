# 0016. A repository's files can only narrow what the agent may do

Status: accepted, 2026-12-05 (1.140.0); extended 2026-12-23 (1.147.0).

Requested by the owner (the 2026-12-05 security wave: "a repository must not take the user's rights"). Rules 20 and 22 in
[`docs/RULES.md`](../RULES.md) hold it.

## Why

- **Business:** a person who opens a cloned repository must not give it their own rights. A project folder is
  attacker input until the person says otherwise.
- **Product:** the mode a person picked is the mode that runs. Before, a project's `<workspace>/.vscode/settings.json` could set an
  autonomous mode in a trusted workspace without the enable question, and a project's `clawAI.hooks` ran on every agent
  event without approval ([CHANGELOG](../../CHANGELOG.md) 1.140.0).
- **Technical:** merged settings let workspace files write the inputs of the guards. `restrictedConfigurations` covers
  only an untrusted workspace, so it is not enough ([rule 20](../RULES.md)). The memory entry is
  [the repository could write what the guard read](../../memory/README.md).

## Decisions

1. **The permission mode comes from the Approval selector** (kept on this computer, per workspace) **or the user
   setting.** A workspace or folder value can only make it stricter. Alternative rejected: migrating old workspace mode
   values; a value the old selector wrote into `<workspace>/.vscode/settings.json` now only limits.
2. **Hooks are read from user settings only.** Project hooks are ignored.
3. **Every setting that widens what the agent may reach, run, trust, spend, send or watch is read with
   `inspect(...).globalValue`**, never with a merging `get` ([rule 20](../RULES.md)). Since 1.147.0 this covers the
   switches for spending, sending and watching features.
4. **A folder may always ask for more privacy** (`LOCAL_ONLY`, `PRIVACY_FIRST`). Its other routing, model and effort
   choices wait for one yes from the user ([2026-12-23 change record](../changes/2026-12-23-bulk-feature-release.md)).
5. **A project sub-agent file `.clawai/agents/<name>.md` can only narrow the task that names it**, and a broken file
   blocks that task. Alternative rejected: letting such a file choose a model on `AUTO`.

## Consequences

- A user who had Auto Edit or Autonomous in a workspace file falls back to the user setting, with a warning that names
  the setting to remove.
- In an untrusted workspace a program named in a repository's git config makes reads and writes refused; git 2.26 or newer is needed
  ([ADR 0019](0019-approvals-show-the-real-effect-and-protected-files-always-ask.md)).
- Tests: `tests/unit/repository-settings-boundary.test.ts`, `tests/unit/review-fixes.test.ts`,
  `tests/unit/editor-browser-network-guard.test.ts`.
- Rollback: revert the release. Nothing was migrated.
