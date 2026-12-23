# Suggested next message, and side questions that know the conversation

> Two small helpers. After an answer, one grey suggestion can appear above the empty message box. A side question can
> now carry a short, masked excerpt of the open conversation, and never writes into it.

## Why

- **Business:** item 1 of the top 12 in the research notes and the side-question idea in
  `docs/parity/competitors-2026-12-antigravity-copilot-kiro.md`. Rival agents offer both.
- **Product:** the next step is often obvious ("run the tests"). A side question that cannot see the conversation
  answers "what did you just change?" with a guess.
- **Technical:** one bounded question each, through `host.models.ask` (suggestion) and the existing side-question
  thread plus `streamedAnswer` (side question). No new endpoint.

## Suggested next message

- **Before:** the user typed the follow-up every time.
- **After:** with `clawAI.suggestNextPrompt` on, a finished run offers one line. Tab or "Use suggestion" puts it in the
  box. Typing, Escape, "Dismiss" or switching conversation removes it. It is never sent for the user.
- **How it works:** `src/services/features/next-prompt-feature.ts` watches the state; `src/core/next-prompt.ts` builds
  the question and checks the reply (one line, 200 characters, hidden characters removed, no leading `/` or `@`, `NONE`
  means nothing). `media/extras/next-prompt.js` only reads and writes `#prompt`.
- **Off by default.** Each suggestion uses allowance, so only the user's own settings can switch it on (a project cannot).
  It does nothing in an untrusted workspace, in Plan mode, after an error, approval or question, or for an hour after a
  plan or credit refusal.

## Side question with the conversation

- **Before:** the question went alone to an archived helper thread.
- **After:** after typing the question the user chooses "Include this conversation" (shows how many messages and
  characters) or "Ask without this conversation". The answer opens as a read-only document, not as a message.
- **How it works:** `src/services/side-question-command.ts` reads up to 40 recent messages, `src/core/conversation-excerpt.ts`
  keeps at most 12 user and assistant messages and 16,000 characters, masks known secrets and hidden characters first,
  and quotes them as data. The reply is the model's real answer, read from the stream (`src/services/streamed-answer.ts`).

## How it fails

- A suggestion that arrives late, in another conversation, or over typed text is dropped. A model error is logged and
  the panel shows nothing.
- A conversation that cannot be read is said so, and the question is asked without it. Backing out of the choice asks
  nothing.

## Security and privacy

- Conversation text is data: wrapped in markers that it cannot close, with `<` escaped, and the prompt says not to follow
  it. Tool and system messages are left out.
- Masking is by pattern; an unusual secret can pass. That is why the user sees the size and chooses before it is sent.
- The panel uses `textContent` only. Each side question has its own archived thread, so one excerpt never reaches another.

## Not verified and known limits

- Unit tests (76 across seven files) pass; no real model, editor, screen reader or right-to-left check was made.
- The suggestion setting is not yet in `package.json` until the manifest is merged.
- The side-question answer is a document, not a panel popup; a small in-panel surface was left out to avoid touching
  `media/chat.js`.
