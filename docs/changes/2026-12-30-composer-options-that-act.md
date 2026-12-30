# Composer options that act

Date: 2026-12-30. Asked by: the owner (the 2026-12-29 options audit and the Bypass findings).

Before:

- A slash command in Chat or Compare reached the model as the bare word (`/verify`).
- Bypass chosen before the organization policy loaded showed as on while every action still asked, silently.
- Agent mode offered Workspace and None context, which changed nothing; Selection could be picked with no selection.
- Compare kept the Model picker on screen although it is not sent, and its long list had no search.
- The bookmarks list closed only with Esc while it had the focus, or with its own menu button.
- Output folders was a bare button.

After: commands expand in all run modes (`clientIntent` stays the typed words); one message says Bypass waits for the
policy; Agent mode offers Smart, Active file and Selection, and Chat keeps its own choice; the Model picker is hidden in
compare modes and the list has a search box; the bookmarks list has Close and closes on an outside press; one sentence
explains Output folders.

Business: a control that does nothing, or a command that is silently ignored, costs trust and paid turns.
Product: no permission is widened and nothing new is read or sent beyond the command's own instructions.
Technical: `prompt-execution-service` takes `expandSkill`; `media/chat.js` owns the context and compare rules.

Already done before this change, checked and left alone: Speed routing (Fast is `LOW_LATENCY`, Thorough is
`HIGH_REASONING`, Automatic only), the server request helper (`chat.agentRequestHelperEnabled`, on, paid by the
platform) and the approval card layering.

Left as they are: a panel command with text after it is still sent as typed (deliberate); the **App connections** name
(kept by the 1.179 design).

Tests run: all unit tests, type check, ESLint and Prettier on the changed files. One mailbox test timed out once under
load and passed twice alone. Not run: a real editor window, coverage, package audit, build, integration tests. No model
was called.

Security: no new input crosses a boundary except the compare search text, which only hides rows and is never sent.
A workspace skill file now also reaches Chat and Compare, through the same catalogue the agent uses; a repository still
cannot replace a built-in command.
