# 2026-12-31: package removals ask, a silent run fails, a slow upload is cleaned up

Asked by: the owner (test the newest changes, then fix what is found). Version: 1.195.0 (1.194.0 stopped in CI and was never published).

## Before

- Bypass permissions removed packages and extensions, and reset hosted data, without asking.
- A command line, SDK or sub-agent run that returned no words and called no tool ended as done, exit 0.
- An upload that passed the request timeout was abandoned, and the server could keep the file.

## After

- Those removals and resets ask. `kill`, `chmod`, `truncate`, redirects, `make clean` and `cargo clean` still do not.
- Such a run is `failed`. Completion checks and the plan gate still run and may continue it.
- The single upload, chunked `init` and `complete` stay open for 600 s. The caller waits 180 s and a later answer is
  deleted. `clawAI.requestTimeoutMs` no longer applies to these three.

## Why

- Business and product: Bypass must not change a project or hosted data without a question; a script must not build on
  an empty result; a person's file must not stay behind.
- Technical: a terminal event says a run ended, not that it did anything; an id that never arrives cannot be deleted.

## Alternatives

- An idempotency key on upload and init would also cover a dropped connection. It needs the file service, outside
  this repository.

## Limits

- A dropped connection can still leave a file behind.
- The destructive check reads text only and cannot see inside script files.

## Tests

Results: [QA record](../qa/2026-12-31-release-1.195.0.md).
