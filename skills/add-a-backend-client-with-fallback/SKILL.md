---
name: add-a-backend-client-with-fallback
description: Add a client for a ClawAI backend route that older backends may not have. Use when the extension ships ahead of the backend migration.
---

# Add a backend client with fallback

The extension must keep working against a backend that predates the route.

## When to use

The extension calls a ClawAI backend route that older or self-hosted backends may not have yet.

## When NOT to use

The route already exists on every supported backend (use the existing client), or the call is not HTTP (`src/backend/` is the only HTTP layer).

## Procedure

1. Client in `src/backend/<name>-client.ts`; `src/backend/` is the only HTTP layer.
   Use a shared requester type (`ResearchRequester` in `research-client.ts`, `Requester` in
   `model-catalog-client.ts`, or the narrower one a neighbouring client declares), never a bare `fetch` elsewhere.
2. Validate every response with a zod schema (`*.schemas.ts`); types in `*.types.ts`,
   constants in `*.constants.ts`. Never trust an unvalidated body.
3. Treat a missing route as an answer, not a crash: catch `BackendRequestError` and map
   `404/405/501` to a typed result. Model: `ROUTE_MISSING` and `route-missing` in
   `src/backend/artifact-client.ts`. Other shapes already in the tree: `isUnsupportedRoute` and
   `orUnsupported` in `src/backend/remote-session-fallback.ts` (404 or 501, returns `undefined`),
   `usage-breakdown-client.ts` (404 leaves the section out, 403 hides the organization part) and
   `model-access-client.ts` (fails open, no entries on any error). Rethrow every other error
   unchanged (401 refresh is central).
4. Callers show an honest, localized degraded state ("your backend does not support X yet"),
   never a silent success.
5. Document the route and the backend version/migration it needs in `docs/API_CONTRACTS.md`.
6. User-visible errors go through `src/backend/backend-error-message.ts`; redact bodies.
7. Tests in `tests/unit/`: success, 404 fallback, 5xx propagation, schema mismatch, abort.
8. If security-critical, add the file to `NAMED_CRITICAL_FILES` in
   `scripts/labs/verify-coverage-scope.mjs` and to the coverage include in `vitest.config.ts`.

## Commands

```bash
npx vitest run tests/unit/<name>.test.ts   # for example tests/unit/usage-breakdown.test.ts
git add <new files>                         # coverage:scope reads tracked files
npm run coverage:scope
```

## Pitfalls

- A backend URL that is not on this machine must be HTTPS (`normalizeAppUrl` in `src/core/configuration.ts`);
  do not relax it for tests.
- A client with no caller is dormant code (`docs/RULES.md` rule 1): wire it before claiming it.
- The 404 set differs by file (`404/405/501` in `artifact-client.ts`, `404/501` in `remote-session-fallback.ts`):
  pick the one your route needs and test it.

## Definition of done

Client exists with schema validation, a typed route-missing fallback, a localized degraded state, tests for success/404/5xx/schema mismatch/abort, and the route documented in `docs/API_CONTRACTS.md`.

## Review when

- A client under `src/backend/` changes how it treats 404, 405 or 501, or `NAMED_CRITICAL_FILES` in
  `scripts/labs/verify-coverage-scope.mjs` changes.
- `docs/API_CONTRACTS.md` changes its route tables.

Last verified: 2026-12-24 against version 1.148.0.
