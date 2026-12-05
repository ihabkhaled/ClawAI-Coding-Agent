# workspace.contract tool

> The agent can check a running API against its OpenAPI or Postman file.

## Business why

- Shows that an API matches its promise before delivery.
- _Unknown - ask the owner and record the answer._ (Demand.)

## Product why

- Switch: `clawAI.tools.contractChecksEnabled` (user setting, machine scope) plus `clawAI.tools.httpAllowHosts`.
- `list {path}` sends nothing; `check {path, url}` runs the safe requests.

## How it works

- OpenAPI 3 or Postman v2 JSON inside the workspace, 1 MiB, 200 operations.
- GET and HEAD only, one at a time, no redirects, only to the origin of `url`; 25 requests by default, 10 s each.
- Only `accept` and `content-type` headers come from the file; auth blocks and scripts are never read; credential-named query values are dropped.
- Checks status, content type (OpenAPI) and required top-level keys. `ok` is false when operations were not run.

## Decisions

- Classed as a fetch. Methods that change data are never sent from the editor.
- Rejected: running Postman scripts, YAML (no YAML dependency), sending credentials.

## History

- 2026-12-05: added, off by default, editor only. Requested by the owner (coding agent wave). Before: no such tool.

## Tests and evidence

- `tests/unit/contract-import.test.ts`, `contract-runner.test.ts`, `opt-in-wave-wiring.test.ts`.
- Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Known gaps and risks

- Never run against a live API. Protected endpoints show as status mismatches. No Swagger 2, nested schema checks, CLI or SDK.

## Open questions

- GAP: Should authenticated checks use the HTTP tool token vault?
