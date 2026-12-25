# Failure reports say where a run failed (2026-12-25, 1.159.0)

**Requested by** the lead, for the self-healing program. Written by an agent (Claude Code).

**Why, business.** A repair can only start from a report somebody can reproduce. **Why, product.** A person still has
to describe nothing. **Why, technical.** A code and a count rarely name a cause; a step and our own frames do.

**Before.** A failed run sent its code, the tool name, the try number, versions and counts.

**After.** It also sends:

- `message`: `class=<ErrorClass> step=<step>`, both from fixed lists (`diagnostic-report-context.constants.ts`). A class
  that is not listed is `Other`. Steps: start, stream, tool-admission, tool-run, result-post, finish.
- `log_tail`: at most 8 lines `at <function> <line>:<column>`, only frames whose file is exactly this extension's bundle.
  A name must look like an identifier; one that looks generated or like a secret is left out.
- `stack_fingerprint`: SHA-256 of the function names, so moved lines stay one fault.
- `consent_category`: `DIAGNOSTICS_WITH_LOG_TAIL` when frame lines are present (the server drops them under any other
  category), else `DIAGNOSTICS`.

The consent version is 2: reports stop until each person agrees again (**ClawAI: Turn Failure Reports On or Off**).
The consent screen says what is new in all 13 languages.

**Never added.** Error messages, paths, run or chat ids, frames of VS Code, Node, dependencies or other extensions.
The error message is cut off the stack before frames are read; when it cannot be, no frame is sent.

**Privacy risk that remains.** Function names say which feature was used.

**Alternatives.** Send the error message after redaction (rejected: it quotes paths, prompts and file content). Send
the run id to find server logs (rejected: it links a report to a conversation). Ship source maps (not needed: the
bundle is not minified, so names lead to the source).

**Server.** No change: the incident service already accepts the three fields. Its sanitizer left 7,538 function names of
the built extension unchanged and quarantined none.

**Tests.** `tests/unit/diagnostic-report-context`, plus the event, tracker, commands and feature tests of failure
reports. The feature test also drives a real error from the registered feature to the request body: nothing is sent on
the older consent, and after agreeing only the fixed words and our own frame are. Not proven in a real editor window.
