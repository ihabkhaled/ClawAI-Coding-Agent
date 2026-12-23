# zod

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^4.6.7`
- **Kind:** runtime
- **Declared in:** `package.json`
- **Used in:** 180 files
  - `src/backend/agent-remote-client.ts`
  - `src/backend/artifact-client.ts`
  - `src/backend/backend-client.ts`
  - `src/backend/backend-client.types.ts`
  - `src/backend/backend-response.ts`
  - `src/backend/backend-runtime-client.ts`
  - `src/backend/channel.schemas.ts`
  - `src/backend/channel.types.ts`
  - `src/backend/contracts.ts`
  - `src/backend/credit-wallet-client.schema.ts`
  - `src/backend/credit-wallet.types.ts`
  - `src/backend/device-pairing-client.ts`
  - `src/backend/feedback-client.ts`
  - `src/backend/file-client.ts`
  - `src/backend/integration-contracts.ts`
  - `src/backend/model-access-client.schema.ts`
  - `src/backend/model-access-client.types.ts`
  - `src/backend/model-catalog-client.ts`
  - `src/backend/organization-policy-client.ts`
  - `src/backend/pdf-text-client.ts`
  - `src/backend/presence-client.ts`
  - `src/backend/remote-job.schemas.ts`
  - `src/backend/remote-job.types.ts`
  - `src/backend/remote-session-client.ts`
  - `src/backend/remote-session-contracts.ts`
  - ... and 155 more
- **Decisions and incidents:** `docs/adr/0004-goal-declared-flagship-stages.md`
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Everything that crosses a boundary is parsed, not trusted: backend responses, webview messages, config files, saved state, tool arguments. The reason for choosing zod over another validator is _Unknown - ask the owner and record the answer._

## How we use it

`src/backend/contracts.ts` parses backend answers with `.loose()`, so a field the backend adds is not a failure. Local records and process starts use `.strict()`. It also types the webview message union and the plugin and MCP manifests. About 180 files import it (generated count above).

## Pitfalls and incidents

1.116.0 found the deprecated `message` option; it is `error` now. The JSON Schemas under `schemas/` can drift from the Zod sources, so `tests/unit/clawai-json-schemas.test.ts` compares the property sets both ways.

## Upgrade and security notes

Runtime dependency, `^4.6.7`. Run `npm run typecheck` and the unit lane after a bump: parse strictness is the contract with the backend. See [libraries README](README.md).

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
