# Rules for some files only

> Rule files that say which files they are for, in `.clawai/rules/`, plus read-only use of the rule files other agents
> already keep in a repository. A rule is loaded only when a file it is for comes into play, in the editor and in the
> CLI and SDK.

## Why

- Business: item 8 of `docs/parity/competitors-2026-12-windsurf-cline-others.md`. A team that already wrote rules for
  another agent should not write them twice, and a long rule list should not eat the model's context on every request.
- Product: rules for `*.test.ts` files are noise while editing a stylesheet.
- Technical: the one project-rules path put everything in front of every request, and only the top `AGENTS.md`.

## Before and after

- Before: the top-level summary of `CLAUDE.md` or `AGENTS.md` and the three `.clawai` notes, for every request.
- After: those still load. In addition, rule files whose header names paths load when a matching file is mentioned
  (`@file`, a path such as `<folder>/main.ts`, or `main.ts:3-9`), open or visible in the editor, or read or edited by a tool. The rule
  comes with the tool result the first time a file is touched. Each rule text is sent once per conversation.
- A command, `ClawAI: Show the Rules in Use for the Current File`, lists every rule file with the reason it is or is not
  used, opens it, or turns it off for this workspace.

## What is read

- `.clawai/rules/**/*.md` (top of the workspace and every folder above a file): `paths:` list. No header means always;
  `paths: []` means never.
- `.cursor/rules/**/*.mdc`: `alwaysApply`, `globs`; a rule with neither waits to be picked by the model or the user, so
  it is never loaded here.
- `.clinerules/*.md` (or one `.clinerules` file) and `.cline/rules/*.md`: `paths`, as for ClawAI.
- `.github/instructions/**/*.instructions.md`: `applyTo`, comma separated. Without it, not applied.
- `.windsurf/rules/*.md` and `.devin/rules/*.md`: `trigger` (`always_on`, `glob` with `globs`, `model_decision` and
  `manual` are not loaded here). With no `trigger`, `globs` are used if present, otherwise the rule is always on.
- `AGENTS.md` and `CLAUDE.md` in the folders above a file: plain text, always for that folder and below.
- Order is least specific first, most specific last; the same text found twice is kept once at its most specific place.
  When the room is short the most specific rule is the last to go.

## How to use it

- Put a Markdown file in `<workspace>/.clawai/rules/` with a header such as `paths: ["**/*.test.ts"]`.
- Command `clawAI.showRulesInUse`, titled "Show the Rules in Use for the Current File".
- Setting `clawAI.scopedRules`: `all` (default), `clawai` or `off`; machine scope, so a project cannot change it.
- Rules for the editor are chosen in `src/services/features/scoped-rules-feature.ts`; the same selection serves the
  CLI and SDK.

## Limits

- A header longer than 100 lines is reported as broken.
- Files 16 KB, 100 files and 1,000 folder entries per run, 4 folders deep, 20 files matched per step, 24,000 characters
  per block and 48,000 per run. Larger or more is reported in the list, never cut silently.
- Globs run in time proportional to pattern times path (no regular expressions), with a total work cap per step.
  At most 32 patterns of 200 characters, and `{a,b}` groups are expanded to at most 64.

## How it fails

- A header that cannot be read makes the rule unused, never applied to every file by accident.
- A rule folder or file that is a link leaving the workspace, absolute, a network path, or reaching a secret-looking
  file is refused unread, and shown as such in the list.
- A rule no pattern matches is listed as "for other files". An unsafe or missing file is simply not named.

## Security

- Rules are repository text: wrapped as untrusted, stripped of hidden characters and secrets, and unable to close their
  block. Only `paths`, `globs`, `applyTo`, `trigger` and `alwaysApply` are read from a header; a tool, hook, command,
  model or permission named in one is never looked at. Rules only add text; nothing is widened.
- The setting `clawAI.scopedRules` (`all`, `clawai`, `off`) is read from the user's own settings only. Nothing loads in
  an untrusted workspace. If `clawAI.loadKnowledge` is off, other agents' files are not read.

## Where the code and tests are

- Header and scope rules: `src/core/scoped-rule-header.ts`, `src/core/scoped-rule-scope.ts`,
  `src/core/scoped-rule.constants.ts`.
- Reading, selecting and running: `src/sdk/scoped-rules-read.ts`, `src/sdk/scoped-rules-select.ts`,
  `src/sdk/scoped-rules-run.ts`, `src/sdk/scoped-rules.constants.ts`.
- Editor side: `src/services/scoped-rules-context.ts`, `src/services/scoped-rules-ui.ts`,
  `src/services/features/scoped-rules-feature.ts`.
- Tests: `tests/unit/scoped-rule-scope.test.ts`, `scoped-rules-read.test.ts`, `scoped-rules-select.test.ts`,
  `scoped-rules-run.test.ts`, `scoped-rules-context.test.ts`, `scoped-rules-feature.test.ts`.

## Not verified

- Nothing was run against a real editor window. Unit tests use temporary folders. Link tests are skipped silently on a
  machine that cannot create links.
- Cursor's rule page could not be read today (its address redirects); its fields follow its long-standing `.mdc` format
  and are unconfirmed. Copilot, Cline, Windsurf and Claude Code pages were read on 2026-12-23.
- Not read: `.claude/rules/` (a documented Claude Code folder with `paths`), the Cursor `description` field, and
  `AGENTS.md` files that Windsurf and Copilot treat as nearest-wins; here all matching levels are added, nearest last.

## Review when

- A rule folder, header field, limit or the setting `clawAI.scopedRules` changes.
- `src/sdk/scoped-rules.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
