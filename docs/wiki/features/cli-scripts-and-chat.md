# CLI for scripts and the terminal chat

> `clawai -p` takes piped text, checks its answer against a JSON Schema, can write the answer to a file, stays quiet and stops at a spend limit. `clawai chat` keeps one conversation going in the terminal.

## Business why

- Scripts and CI jobs are where a coding agent earns its keep unattended: a pipeline needs input in, one checked answer out, and a hard stop on cost. Rival command lines already offer all of it (parity rows G34 and G36 in [competitors-2026-12-claude-codex-cursor](../../parity/competitors-2026-12-claude-codex-cursor.md)).
- Direct revenue value: _Unknown - ask the owner and record the answer._ The spend limit protects the customer's allowance, which is a trust point more than a revenue one.

## Product why

- User problem, scripts: `git diff | clawai -p "Review"` had no way to hand over the diff, and a script could not know whether the answer had the shape it needs.
- User problem, chat: one prompt per run loses the conversation and cannot ask for approval in the middle.
- Key behaviour:
  - Flags (full list in [HEADLESS](../../HEADLESS.md)): `--stdin` / `--no-stdin`, `--output-schema <file>`, `--answer-file <file>`, `-q` / `--quiet`, `--max-spend <dollars>` and, for the chat, `--resume <threadId>`.
  - Piped text goes behind the task as data, marked with a random id; the newest 24,000 bytes are kept (`PIPED_INPUT_MAX_BYTES` in `src/headless/piped-input.constants.ts`).
  - `--output-schema` prints only checked JSON; a wrong answer is corrected on the same thread up to twice, then exit 1 `OUTPUT_SCHEMA_MISMATCH`.
  - `--answer-file` writes a new file, never replaces one, and writes nothing for a run that did not complete.
  - `--quiet` prints the answer, and only the reason when the run did not complete.
  - `--max-spend` ends the run as exit 5 when the account has spent the amount.
  - `clawai chat`: multi-line input, streaming answer, approvals shown in full, `/help /exit /new /thread /history`, history, `--resume`, Ctrl+C stops the run and a second one leaves, no colour.

## Before and after

- Before: `-p` only; text on a pipe was ignored; the only output contract was text, json and stream-json; text from the model was printed as it came; a limit meant turns, calls or time only.
- After: all of the above. Text from the model and tools is stripped of terminal codes in every text path.

## How it works

- All files below are in `src/headless/`. `headless-script-input.ts` reads the schema file, checks the answer file and reads the piped text, all before any request. `piped-input.ts` reads the stream (tail kept, silent pipe given up after 3 s unless `--stdin`).
- `output-schema.ts` compiles and checks the schema (a keyword it cannot check refuses the file); `structured-output.ts` finds the JSON in the answer and asks again.
- `headless-script-run.ts` runs the corrections inside the whole command's call and time limits and turns a spend stop into exit 5; `spend-guard.ts` reads the account's figures every 10 s (`spend-guard.constants.ts`: a read times out after 20 s, 3 failed reads in a row stop the run).
- `headless-script-output.ts` prints the final output and writes the answer file (flag `wx`, mode 0600).
- `chat-cli.ts` is the loop; `chat-terminal.ts` is readline; `chat-input.ts` joins lines; `chat-interrupt.ts` is the Ctrl+C rule; `chat-history.ts` keeps the history. `headless-approval.ts` shows the card.

## How it fails

- No terminal for the chat: exit 2, no questions asked one by one.
- Piped input that is binary, too big, endless, or leaves no room beside the task: exit 2 with the reason, before any request.
- Account figures unreadable at the start of `--max-spend`: exit 1, nothing started. Unreadable three times in a row during the run: the run stops as exit 5.
- Answer file exists: exit 2 before the run. Cannot be written after a completed run: exit 1.
- Chat history cannot be written: ignored.

## Security

- Piped text, model text and tool text are untrusted. The marks carry a random id; escape sequences, C1 controls and direction overrides are removed before printing; the approval card puts every argument line behind a bar and denies a call it cannot show in full.
- The chat asks for approval only at a real terminal, and drops anything typed while a run works.
- No secret is printed: output goes through the redaction used everywhere in the runner; the history never stores a message that redaction would change.
- Nothing here widens a grant. The chat's default mode `ask` shows each sensitive call; a repository file cannot change it.

## Tests

- Unit tests in `tests/unit/`: `headless-scripts.test.ts`, `piped-input.test.ts`, `output-schema.test.ts`, `spend-guard.test.ts`, `chat-cli.test.ts`.

## What was NOT verified

- No live run against a real backend, and no real Windows or macOS terminal: the chat was tested with a scripted keyboard and with Node streams.
- Ctrl+C during a real running tool was tested through the state rule, not by keyboard.
- `--max-spend` stopping a real run mid-way was tested with fake timers and the result mapping, not against a live account.
- The JSON result has no version field yet; the contract is versioned in [HEADLESS](../../HEADLESS.md) and changes only by adding fields.

## History

- 2026-12-23: piped text, schema, answer file, quiet and spend limit for `clawai -p`; `clawai chat`.

## Review when

- A flag of `clawai -p` or `clawai chat` is added, renamed or changes its default, or a limit in `src/headless/piped-input.constants.ts` or `src/headless/spend-guard.constants.ts` changes.
- The JSON result gets a version field.

Last verified: 2026-12-24 against version 1.148.0.
