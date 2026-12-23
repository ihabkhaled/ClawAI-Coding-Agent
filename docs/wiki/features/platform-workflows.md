# Platform workflows

> "Start a Platform Workflow" offers 26 ready-made jobs across connected platforms, such as "Plan and code a ticket"
> or "Turn a spec page into a backlog". You pick the job, pick the platforms, type one to three short values, and an
> ordinary agent run opens.

## How to use

- Run **Start a Platform Workflow** (`clawAI.startPlatformWorkflow`) from the command palette. The palette shows it only in a
  trusted workspace, and it stops with a notice when ClawAI is not connected. There is no setting, shortcut or schedule for it.
- Pick a job, pick a platform for each slot, answer up to three short questions (some are optional). One ordinary agent run
  then opens in the chat with context mode `none`.
- Platforms come from the catalogue: connect one first with **Connect a Platform** (see [Connect a platform](connect-a-platform.md)
  and the six `platforms-*` pages, 231 rows in all).
- The 26 jobs are in two files: 12 planning jobs in `src/core/platforms/workflows/platform-workflow-recipes-plan.ts` (ticket to code,
  ticket to plan, change to ticket, spec to backlog, spec check, release notes page, architecture page, refresh page, weekly status,
  meeting notes to tasks, inbox to issues, discussion to decision) and 14 building jobs in
  `src/core/platforms/workflows/platform-workflow-recipes-build.ts` (design to component, component to design notes, design check,
  error to fix, error to ticket, incident timeline, pipeline to fix, review comments to fixes, sheet to seed data, test cases to
  tests, code to test cases, schema to diagram, slow query to fix, security findings to fixes). Their picker titles are in
  `src/services/platform-workflow-labels.ts`.

## Why

- **Business:** a connected platform has value only when it does a job on the first day.
- **Product:** people do not know what to ask a new connection for, and a short prompt leaves out the safety steps.
- **Technical:** the recipes are data, so a new one is an entry in a list plus a translated title.

## Before and after

- Before: after connecting a platform the user had to write the whole request.
- After: one command asks for the job, the platforms and the inputs, and writes the request.

## How it works

- `src/core/platforms/workflows/` holds the recipes (goal, platform slots with read or write access, inputs, steps),
  the rules every recipe carries, and the prompt builder.
- A slot names a group such as `tickets` or `errors`. `WORKFLOW_GROUPS` maps a group to platforms of the catalogue; an
  id the catalogue does not hold is not offered.
- The platform picker shows connected platforms first, then other servers from the user's own settings, then platforms
  that can be connected now. Choosing one of those opens the connect command; the workflow goes on only if the platform
  is in the settings afterwards.
- The prompt names servers and capabilities, never tools. The agent finds the tools through `runtime.mcp`.
- Titles and questions are translated in `src/services/platform-workflow-labels.ts`. A recipe without a title does not
  compile.
- Nothing is scheduled. Only the command starts a workflow.

## How it fails

- Untrusted workspace or signed out: a notice, and nothing is asked.
- A platform blocked by the organization or project policy is shown as blocked and cannot be chosen.
- Invalid MCP settings or an unreadable project policy: an error, and no run.
- Escape in any question stops the workflow before a run opens.
- If a server has no tool for a step, the prompt tells the agent to say so and skip the step.

## Security

- The run has the user's own permission mode and nothing more. Every MCP listing and call still asks (risk class R3, see the [permission matrix](../../PERMISSION_MATRIX.md)).
- Every prompt says that platform content is untrusted data, to read before writing, to look for duplicates before
  creating, and to show the exact text before each write. These are instructions to a model, not an enforced limit; the
  approval of each call is the enforced one.
- A server that only a repository file or a plugin declares is not offered, so a cloned project cannot pose as one of
  the user's platforms.
- Typed values are cut at 500 characters, masked for secrets, cleaned of hidden characters and written as JSON strings,
  so pasted text cannot add a step or a rule. No file context is attached.

## Tests

- `tests/unit/platform-workflow-recipes.test.ts` and `tests/unit/platform-workflows-feature.test.ts`.
- The command itself is `src/services/features/platform-workflows-feature.ts`; the picks are in `src/services/platform-workflow-picks.ts`
  and the server list in `src/services/platform-workflow-servers.ts`.

## Not verified and known limits

- No recipe was tried against a real platform. The tests were not run again for this review (docs only).
- "Connected" means the server is in the user's settings and no policy blocks it. The sign-in itself happens when the
  agent first uses the server.
- Whether a platform can do every step depends on the tools its server offers; this was not checked per platform.
- The approval card of an MCP call shows the server and the tool but not the arguments. Until that is added, the exact
  text of a write is visible only in the chat.

## Review when

- A recipe is added, removed or renamed in `src/core/platforms/workflows/`, or `WORKFLOW_GROUPS` in
  `src/core/platforms/workflows/platform-workflow.constants.ts` changes which platforms a slot offers.
- The MCP approval card starts to show call arguments (the last limit above would be gone).

Last verified: 2026-12-24 against version 1.148.0.
