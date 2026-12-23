# What can I do here? (the front door)

> One command, "ClawAI: What Can I Do Here?", lists what ClawAI does in eight groups and runs the one you pick.

## Why

- Business: 152 commands are contributed and 136 show in the palette. People who cannot find a feature do not use it, and cannot tell it from one that does not exist.
- Product: a new user wants to know "what can I ask for", not read command names. A list by intent (Ask, Change, Review, Undo, Connect, Create, Automate, Settings) answers that in one place.
- Technical: the list is data in `src/services/show-features-groups.ts`. Each entry is a command id plus the command's own title, so the list and the palette name a thing the same way. `tests/unit/show-features.test.ts` reads `package.json` and `package.nls.json` and fails when an entry names a command that does not exist or a title that no longer matches.

## Before and after

- Before: the palette, many entries, with similar names for review (seven) and undo (four).
- After: one entry point from the palette, the "More actions" menu of the chat view and the last Getting Started step. The renamed commands say what they look at and whether they spend allowance; their ids did not change, so keybindings and settings keep working.

## How it works

- `src/services/features/show-features-feature.ts` registers `clawAI.showFeatures`, shows a quick pick with one separator per group and runs the picked command with `executeCommand`. It adds no approval, setting or permission of its own: the picked command asks what it always asks.
- Commands that only make sense in one state are hidden from the palette until then: Send Plan Comments and Approve Plan while a plan document is open, Stop Watching CI while a watch runs (context `clawAI.ciWatchRunning`), and the model team and reviewed auto mode switches while those are on (`config.clawAI...`).
- Two new Getting Started steps: "Connect your tools" and "Check and undo what the agent did".

## Fails like this

- A picked command that needs a trusted folder or a sign-in says so itself.
- Not yet hidden until usable: Clear Review Findings, Continue After Password Change, Stop Remote Control and Stop Cloud Coding Session (their state lives in code that does not set a context key yet).

## Not verified

- `tests/unit/show-features.test.ts` passed on 2026-12-24 (13 tests).
- No real editor window was opened for this change: the palette order, the "More actions" entry and the walkthrough pages were checked by reading the manifest and by unit tests only.
- The translations were not read by native speakers.

## Review when

- A group or entry in `src/services/show-features-groups.ts` changes.
- A command is renamed in `package.nls.json`.

Last verified: 2026-12-24 against version 1.148.0.
