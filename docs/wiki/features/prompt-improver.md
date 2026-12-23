# Improve my prompt

> A button in the message box rewrites a rough draft into a clearer request. The user checks it, can undo it, and
> sends it themselves.

## Why

- **Business:** item 3 of `docs/parity/competitors-2026-12-windsurf-cline-others.md`; Roo Code documents the same idea.
- **Product:** many requests are two words long. A clearer request saves a wrong run.
- **Technical:** one bounded question through `host.models.ask`; no new endpoint, setting or tool.

## Before and after

- Before: the draft was sent as typed, or rewritten by hand.
- After: the pen button beside the microphone puts a rewrite in the box. "Undo the rewrite" brings back the exact
  original, and "Use the rewrite" swaps again. Edits made in between are kept on the other side of the swap.

## How it works

- `media/extras/prompt-improver.js` reads and writes `#prompt` directly and fires an `input` event, so `media/chat.js`
  resizes the box and updates Send as for typing. It has no code that submits the form.
- `src/services/features/prompt-improver-feature.ts` checks the message, asks the user's selected model and answers only
  the panel that asked. A new question from the same panel stops the older one.
- `src/core/prompt-improvement.ts` writes the question and checks the answer:
  - A leading slash command is never given to the model to rewrite; it is put back exactly as typed.
  - Code, `@` mentions, links, file names with an extension, options and code names must all come back unchanged.
  - A mention or link the user did not write is refused.
  - A change of writing system (Arabic to Latin, for example) and added invisible characters are refused.
- **Very short drafts:** the model is told to state the most likely goal, to have the agent look up missing details in
  the project, never to invent requirements, and to put each assumption on its own line marked as an assumption.

## How it fails

- Any failed check, an unreadable answer or a model error leaves the box as it was and says why. The allowance for that
  question is still used.
- If the draft was edited meanwhile, the box is not touched and the rewrite is offered with "Use the rewrite".
- Cancel, sending the message or an account change stops the question, on the server too. A late answer is ignored.
- An empty box turns the button off. A lone command and an untrusted workspace are refused before anything is spent.

## Security and privacy

- The draft goes to the same service and model choice as a chat message, in an archived helper thread. No file,
  attachment or earlier conversation is added.
- The draft sits between unguessable markers, so pasted text cannot pose as instructions easily; the checks above limit
  what a misled model can put in the box, and the user still has to press Send.
- The text is set as a plain value, never as HTML. The tooltip says that the allowance is used.

## Not verified and known limits

- The tests (`tests/unit/prompt-improvement.test.ts`, `prompt-improver-feature.test.ts`,
  `prompt-improver-script.test.ts`) were written on 2026-12-23 and not run. No real model, editor, screen reader or
  right-to-left check was made.
- Invented requirements, a missing "assumption" mark, and a switch between two languages that share an alphabet cannot
  be detected by code; only the instructions to the model cover them.
- Folder names and file names without an extension are not checked unless written as a mention, in code or with `./`.
- The model does not see the conversation, so "do that again" stays as vague as it was.
