# 0013. The licence is Apache 2.0 with the Commons Clause and a visible copyright notice

Status: accepted, 2026-12-22. Requested by the owner ("use freely no selling, add copy rights everywhere in the
app"; "Yes change coding agent also"). Not reviewed by a lawyer.

## Why

- **Business:** anyone may download, use, change and host the agent for free, but nobody may sell it. Plain MIT
  allowed selling it and allowed hiding who made it.
- **Product:** a person who uses a copy can always see whose product it is and reach https://claw-ai.co.
- **Technical:** a licence condition nobody checks is lost in the next redesign, so tests hold the notice.

## Decisions

1. **`LICENSE` is the unmodified Apache License 2.0 text, the standard Commons Clause License Condition v1.0 and a
   Copyright Notice Condition.** It is the same construction as the ClawAI web app, so there is one licence to
   explain. Rejected: MIT with the Commons Clause (two bases for one product), and a custom licence (untested text).
2. **The project is called source-available, never open source.** A ban on selling does not meet the Open Source
   Definition.
3. **Versions 1.144.0 and earlier stay under plain MIT.** A licence already given cannot be taken back. `NOTICE`
   says so.
4. **The notice is on every surface the agent draws:** under the panel header (signed in or not), in the App
   connections dialog, the phone pairing panel, the browser sign-in return page, every walkthrough step in every
   language, and the last line of `--help` in both command-line programs.
5. **The panel shows it under the header, not at the bottom.** On a short panel with attachments the composer
   outgrows its row and paints over a line below it; the layout test caught that.
6. **The command line shows it in help only.** Run output, JSON and JSONL never carry it, because programs read them.
7. **`package.json` says `SEE LICENSE IN LICENSE`,** which npm and the VS Code packaging tool accept for a licence
   without an SPDX id. `LICENSE` and `NOTICE` ship in the VSIX, which also carries the command-line bundle.

## Consequences

- A new surface must call `copyrightMarkup` or print `COPYRIGHT_CLI_LINE` ([rule 28](../RULES.md)).
- The Marketplace shows the licence file, not an "MIT" badge.
- A tool that accepts only OSI licences may now refuse the agent.
- The year is a constant in `src/core/copyright.constants.ts` and in the translations; it does not change by itself.
- Third-party packages and `skills/akinator` keep their own licences.
