# Product definition

What this answers: what the ClawAI Coding Agent is, who it is for, what it can do, and what it does not do, as it is in version 1.148.0.

## What it is

A VS Code extension (publisher `clawai`, id `clawai.clawai-coding-agent`) that puts a chat and a coding agent in the editor.
It connects to a user's ClawAI account, so many AI models are available from one place: hosted models, or models run on the
user's own machine through the backend. The agent can read a project, plan, edit files, run commands, use git and drive a
browser. By default it waits for approval before it changes anything, and the user chooses how much it may do without asking.

The same agent also runs without the editor: a command line (`clawai -p "<task>"`, `clawai chat`) and a library (the SDK).
See [HEADLESS](HEADLESS.md) and the [SDK page](wiki/features/sdk.md).

## Problem

Developers using ClawAI need editor-native access to backend models and routing without duplicating credentials, policy,
usage, or orchestration inside VS Code. They also need coding-agent edits that remain reviewable and reversible.

## Users

- developers running ClawAI locally;
- teams connected to a hosted ClawAI deployment;
- administrators validating entitlement and routing behavior, and organizations that set a permission ceiling their members
  cannot exceed ([ADR 0003](adr/0003-permission-modes-under-an-organization-ceiling.md));
- privacy-conscious users who require explicit context and edit boundaries;
- teams that script the agent from a terminal or CI with the command line or the SDK.

## What it can do

Each item links to its feature page. The full list is in the [feature pages index](wiki/features/README.md); every command is in the [commands reference](wiki/features/commands-reference.md), every setting in the [settings reference](wiki/features/settings-reference.md); the words are in the
[glossary](wiki/glossary.md).

- **Chat and route.** Chat in a panel or editor tab; AUTO routing or a model of the user's choice; compare two to five models
  with a judge ([chat](wiki/features/chat-and-streaming.md), [models](wiki/features/models-routing-compare.md)).
- **Change code under approval.** Plan, edit, run commands and tests, use git and pull requests; every change is a diff the user
  can approve and undo; five approval levels (Manual, Strict, Accept edits, Plan, Auto; plus Bypass permissions, picked from one selector beside Send, or cycled with Shift+Tab)
  ([edits and undo](wiki/features/edits-review-undo.md), [permission modes](wiki/features/permission-modes-approvals.md),
  [reviewed auto mode](wiki/features/reviewed-auto-mode.md), [protected files](wiki/features/protected-paths.md)).
- **Control what the model sees.** A context receipt for every request, a `.clawai` folder of rules and notes, rules for some
  files only, private files, and a context meter ([context](wiki/features/context-and-clawai-folder.md),
  [scoped rules](wiki/features/scoped-rules.md), [private files](wiki/features/private-files.md),
  [context meter](wiki/features/context-meter.md)).
- **Long and checked work.** Plans, goals with checks, goal mode, specs, debug mode, sub-agents, a second-opinion model team,
  and long sessions that compact and resume ([plans and goals](wiki/features/task-plan-goals-flagship.md),
  [goal mode](wiki/features/goal-mode.md), [specs](wiki/features/specs.md), [debug mode](wiki/features/debug-mode.md),
  [model team](wiki/features/model-team.md)).
- **Connect tools.** MCP servers, more than 200 ready-made platforms, the connections the user already made on the ClawAI
  website, plugins and hooks ([MCP](wiki/features/mcp.md), [connect a platform](wiki/features/connect-a-platform.md),
  [ClawAI connections](wiki/features/clawai-connections.md), [plugins](wiki/features/plugins-hooks.md)).
- **Look at the real thing.** A hidden browser, an API caller, read-only SSH, API contract checks, the editor's own state
  (open files, terminal, a paused debugger), images, documents, audio and video as text
  ([browser](wiki/features/tool-browser.md), [editor readers](wiki/features/editor-readers.md),
  [vision and media](wiki/features/vision-attachments-media.md)).
- **Create.** Images, audio, short videos, real documents (PDF, Word, Excel and more) and diagram files, each asking first
  ([media](wiki/features/media-creation.md), [file creation](wiki/features/file-creation.md),
  [diagram files](wiki/features/diagram-files.md)).
- **Automate.** Scheduled tasks, cloud routines, runners the user owns, CI watch, automatic pull request review, and the
  command line and SDK ([scheduler](wiki/features/scheduler-routines-cloud-runners.md), [CI watch](wiki/features/ci-watch.md),
  [headless CLI](wiki/features/headless-cli.md)).
- **Understand usage and privacy.** Plan limits and usage in plain words, zero data retention, a redaction layer, a command
  sandbox, and opt-in failure reports ([billing](wiki/features/billing-usage-receipts.md),
  [zero retention](wiki/features/zero-retention-privacy.md), [sandbox](wiki/features/sandbox-redaction-secrets.md)).
- **Use it in 13 languages**, including right-to-left Arabic and Persian, by keyboard and screen reader
  ([localization and accessibility](wiki/features/localization-accessibility.md)).

## Success criteria

- a user can connect, see entitled models and quota, and receive attributed streaming output;
- AUTO and manual routing match backend policy;
- context receipts explain every included and excluded file;
- no file changes without trust, validation, preview, and explicit approval (or a level the user chose on purpose);
- activation stays responsive and release gates produce a reproducible VSIX;
- keyboard, theme, narrow-view, RTL, and 13-locale surfaces remain usable.

## What it does not do

- It does not store provider API keys in VS Code, and it does not hold the user's ClawAI password: sign-in happens in the
  browser.
- It is not a second router, entitlement engine, or conversation database: the ClawAI backend owns money, access, routing and
  history.
- It does not run unattended and ungated terminal, Git commit, push, deployment, or shell actions. Changed 2026-11-28: these
  now exist and are allowed only behind an approval or an explicit grant ([PERMISSION_MATRIX](PERMISSION_MATRIX.md)), because
  the product grew into a coding agent.
- It does not apply generated edits silently, and a repository cannot loosen the approval mode, switch on a spending feature
  or add a hook by being cloned.
- It does not replace the ClawAI web administration experience.
- It is not for sale: the licence is Apache 2.0 with the Commons Clause and a visible copyright notice
  ([NOTICE](../NOTICE), [ADR 0013](adr/0013-source-available-licence-and-visible-copyright.md)).

## Built but not reachable, and not yet proven

Said the same way as the changelog, so nobody reads a promise as a feature:

- Desktop control is released and on by default, and needs an admin to allow it
  and Docker or Podman ([desktop control](wiki/features/desktop-screen.md)).
- ClawAI provides no hosted runners today, and no mobile app uses phone pairing yet
  ([scheduler](wiki/features/scheduler-routines-cloud-runners.md), [channels](wiki/features/channels-mobile-pairing.md)).
- Platform entries were checked against each vendor's pages, not by a full sign-in for every entry.
- Not run for 1.148.0: a live sign-in from the extension to any platform, real paid models, macOS, and page tests in
  Firefox, Chrome or Edge. The translations were not reviewed by native speakers ([CHANGELOG](../CHANGELOG.md)).

## Review when

- A release adds, removes or renames a feature area, or a feature changes from off to on by default.
- The licence, the supported VS Code floor or the list of non-goals changes.

Last verified: 2026-12-24 against version 1.148.0.
