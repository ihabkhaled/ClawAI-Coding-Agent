# workspace.contract tool

> The agent can check a running API against its OpenAPI or Postman file.

## Business why

- Shows that an API matches its promise before delivery.
- _Unknown - ask the owner and record the answer._ (Demand.)

## Product why

- Switch: `clawAI.tools.contractChecksEnabled` (default `false`, machine scope) plus `clawAI.tools.httpAllowHosts` (default empty). Command line: `--contract-checks` with `--http-allow-host`; SDK: `contractChecks`. Tool name `workspace.contract`, category `contract`.
- `list {path}` sends nothing; `check {path, url}` runs the safe requests.

## How it works

- OpenAPI 3 or Postman v2 JSON inside the workspace, 1 MiB, 200 operations.
- GET and HEAD only, one at a time, no redirects, only to the origin of `url`; 25 requests by default (50 at most), 10 s each, 60 s in all by default (180 s at most).
- Only `accept` and `content-type` headers come from the file; auth blocks and scripts are never read; credential-named query values are dropped.
- Checks status, content type (OpenAPI), required top-level keys and the JSON types of top-level properties. `ok` is false when operations were not run.

## Decisions

- Classed as a fetch. Methods that change data are never sent from the editor.
- Rejected: running Postman scripts, YAML (no YAML dependency), sending credentials.

## History

- 2026-12-05: added, off by default, editor only. Requested by the owner (coding agent wave). Before: no such tool.

- 2026-12-23: command line (`--contract-checks`) and SDK (`contractChecks`), category `contract`, hosts from
  `--http-allow-host`. Business: a delivery can prove its API in CI. Two limits fixed: a top-level property of the wrong
  type is now a failure (before: only a missing key was), and a request cancelled in flight counts as not run (before: it
  was counted nowhere). Property types and required keys are compared only when the answer has the documented status.
  Not verified: no check was run by the author, no live API.

## Where the code is

- `src/sdk/contract-tool.ts`, `contract-toolkit.ts`, `contract-runner.ts`, `contract-import.ts`, `contract-openapi.ts`, `contract-postman.ts`, `contract-tool.constants.ts`; editor side `src/infrastructure/contract-tool-executor.ts`.
- `clawai orchestrate` does not offer it (`src/headless/orchestrate-args.ts`).

## Tests and evidence

- `tests/unit/sdk-opt-in-tools.test.ts`, `headless-args-opt-in.test.ts` (2026-12-23).

- `tests/unit/contract-import.test.ts`, `contract-runner.test.ts`, `opt-in-wave-wiring.test.ts`.
- Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Known gaps and risks

- Never run against a live API. Protected endpoints show as status mismatches. No Swagger 2, nested schema checks, formats or `oneOf`. `clawai orchestrate` does not offer it.

## Open questions

- GAP: Should authenticated checks use the HTTP tool token vault?

## Review when

- A limit in `src/sdk/contract-tool.constants.ts` or the setting `clawAI.tools.contractChecksEnabled` changes.
- The tool starts to send methods other than GET and HEAD, or reads YAML.

Last verified: 2026-12-24 against version 1.148.0.
