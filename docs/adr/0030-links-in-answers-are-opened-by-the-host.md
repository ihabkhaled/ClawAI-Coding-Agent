# 0030. A link in an answer is opened by the host

Status: accepted, 2026-12-30.

## Why

- **Business:** answers cite pages; an address a person has to copy by hand makes the product look unfinished.
- **Product:** the owner asked for links that can be clicked in the agent panel.
- **Technical:** the address comes from a model, so it is untrusted. The panel is untrusted too: a message from it is
  validated like any other input.
- **Before:** links stayed as typed Markdown.

## Decisions

1. The panel draws a link with no `href`. A click or Enter posts `{ open: address }` on the `answer-rich` extra.
2. The host checks the message and the address (`src/core/answer-link.ts`: `http` and `https` only, no user name or
   password, no invisible characters, at most 2,000 characters) before `vscode.env.openExternal`. The parser uses the
   same function, so nothing is drawn as a link that the host would refuse.
3. The tooltip is the normalized address.

## Alternatives

- A plain `<a href>`: the editor would open it itself, with no check of ours on the scheme.
- Command links (`command:`): they run editor commands; never from model text.

## Consequences

- A link cannot be opened with a middle click or copied from a context menu; "Copy" on the answer keeps the original.
- Not verified in a real editor: whether the editor asks before opening an unknown domain, and how it treats an
  address whose query holds percent-encoded characters.
- Tests: `tests/unit/answer-tables-and-links.test.ts`, `tests/playwright/answer-tables-links.e2e.ts`.
