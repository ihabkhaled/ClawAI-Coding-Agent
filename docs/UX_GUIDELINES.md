# UX guidelines

The ClawAI view is a quiet VS Code-native flight deck, not a replica of a
consumer chat page. The route rail keeps backend, route, context, token, and
plan provenance visible while the conversation remains primary.

## Principles

- Use VS Code theme variables; preserve contrast in light, dark, and
  high-contrast themes.
- Keep AUTO/manual route and provider/model attribution explicit.
- Make busy, disconnected, error, quota, and cancellation states visible.
- Render context receipts and edit previews before asking users to trust an
  operation.
- Keep destructive or modifying choices modal and explicit.
- Show what an approval will really do: the full command, request, statement,
  commit or typed text, with hidden characters made visible and secrets hidden.
  A call that cannot be shown honestly is not run.
- Say what a control does in its name: an approval level does what its label
  says (Strict asks every time; Plan can still read), a switch that spends money
  or sends data starts off and says what it costs when it is turned on.
- Preserve focus outlines, semantic landmarks, labels, live regions, and a skip
  link.
- Support keyboard-only operation, narrow sidebars, zoom, and RTL layouts.
- An answer's direction comes from its own words, never from the display language: each paragraph, list, table and
  cell takes the direction of its letters (right to left when the first letter is, or 30 percent of letters are);
  code, formulas and addresses stay left to right. A list keeps its markers on one side.
- A chart always has the same values in words under it; right-to-left labels make bars grow from the right.
- A made file is never a lone card: it says what was made and offers Open and Save as.
- A wide table scrolls in its own box; the panel never scrolls sideways.
- Render untrusted strings as text.
- Keep the copyright notice visible on every surface and at every size
  ([rule 28](RULES.md)). In the panel it sits under the header, where the
  composer cannot cover it.

The webview collapses the detailed route rail at narrow widths without hiding
the active route summary. Model comparison appears only in compare/judge mode
and enforces two to five selections.

Disconnected state is a dedicated gateway, not a disabled workbench. It exposes
only the product identity, backend origin, Connect action, authorization
progress/error feedback, and a short browser-auth security explanation. The
conversation workbench becomes available only after authentication.

## Where things live

- **Containers.** One Activity Bar container, **ClawAI**, holds twelve views
  (Chat, Getting Started, Model & Route, Context, History, Needs You, Tasks,
  Findings, Delivered Files, Plugins, Agents and Runs, Specs); a second
  container can hold the chat in the Secondary Side Bar. Getting Started shows
  only while setup is incomplete, and Specs only in a trusted workspace
  (`package.json` `contributes.views`).
- **Commands that fit one state show only then.** Approve Plan, Stop Watching
  CI, the model team and reviewed auto mode switches, and similar commands are
  hidden from the palette until they make sense. The front door, **What Can I
  Do Here?**, lists everything in eight groups so nobody scrolls a hundred
  palette entries ([front door](wiki/features/show-features.md)).
- **First run.** Getting Started is a four-step checklist (sign in, open a
  folder, trust it, load models). The walkthrough has nine steps and every
  step ends with the copyright line.
- **Fullness is shown, not hidden.** The context meter shows how full the
  selected model's window is when a model is picked by hand (no bar with AUTO)
  and offers to summarize before it is full
  ([context meter](wiki/features/context-meter.md)).
- **Approvals.** An approval is a card in the chat, a notice, and a row in
  Needs You. Edit plans can be accepted or rejected change by change; plans can
  be commented on before anything runs
  ([plan comments](wiki/features/plan-comments.md)).
- **Reviewing and undoing.** One tab lists every file the agent edited, most
  important first, with undo for one or all
  ([review all changes](wiki/features/review-all-changes.md)).

## Words and languages

New visible strings must use `vscode.l10n.t` or package NLS and be regenerated
for all supported locales (English plus 12 translations; `npm run l10n:build`,
`npm run l10n:verify`). A brand name that is the same in every locale is a
plain constant. Command titles come from `package.nls.json`, so a title is
changed there once. Titles use plain words over jargon (the command is "Set Up
Second-Opinion Models" for what the docs call the model team); the glossary
keeps both names ([glossary](wiki/glossary.md)).

More detail, the settled decisions with their sources, accessibility and the
known gaps are in the [UX wiki page](wiki/ux/README.md).

## Review when

- A view, a first-run step, an approval control or a panel layout rule changes.
- A principle here is added, removed or no longer matches a test.

Last verified: 2026-12-24 against version 1.148.0.
