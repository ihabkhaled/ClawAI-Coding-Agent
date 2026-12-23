# Billing, entitlement and quota integration status

> What the extension does today about plan entitlements, usage limits and credit, and which parts of the platform program
> _Billing & Subscription Hardening v2_ it has not implemented. Companion to `<clawai>/docs/implementation/billing-subscriptions-v2/`
> in the ClawAI platform repository.

## Standing principle

Per `CLAUDE.md`: _the backend owns entitlements and quota; the extension owns UX._ The extension gives accurate feedback and
never authority. Nothing it caches can widen an allowance, and the backend refusal is the enforcement point (the
token deduction happens in the platform's chat service, not here).

## What exists today (checked 2026-12-24, version 1.148.0)

| Concern                    | Implementation                                                                                                                                                                                                    | Authority                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Entitlement read           | `BackendClient` calls `GET /auth/me/entitlements` (`entitlementsSchema`, `src/backend/contracts.ts`)                                                                                                              | backend                                             |
| Usage read                 | `GET /auth/me/usage` (`usageSchema`: day, week and month windows with `used`, `limit`, `remaining`, `periodKey`) and `GET /auth/me/usage/breakdown`                                                               | backend                                             |
| Credit wallet              | `GET /credit/me` (`credit-wallet-client.ts`): connector credit and the free allowance with `meterUsedPercent`; a server without the route shows the token windows only                                            | backend                                             |
| Cloud execution            | Runtime V2 run start (`POST /chat-messages/runtime/runs`), `POST /chat-messages`, `POST /chat-messages/parallel`                                                                                                  | backend                                             |
| Model catalog              | `GET /routing/models?isExecutionCapable=true`; `POST /chat-messages/model-access` adds the cost mark and the covered-by-allowance hint (fails open, hint only)                                                    | backend                                             |
| Refusal wording            | One table of limit codes to sentence and action: `src/core/limit-refusal.constants.ts`; only a limit that buying clears gets an upgrade or top-up link (`src/core/billing-link.ts`)                               | extension (wording), backend (the refusal)          |
| Request admission          | `src/services/request-admission-service.ts` is **local only**: it freezes the workspace folder, captures the account epoch and session, and stops a request if either changed mid-flight. It has no quota concept | extension (safety, not entitlement)                 |
| Account switching          | `AccountEpoch` (`src/core/account-epoch.ts`) invalidates in-flight work when the signed-in account changes                                                                                                        | extension                                           |
| Token telemetry            | `src/core/token-telemetry.ts`: each receipt is `estimated` or `reported`; the backend's own numbers win when it sends them                                                                                        | local estimate unless `reported`; not billing truth |
| Run budget                 | `src/core/runtime/runtime-run-budget.ts`: a local bound per run                                                                                                                                                   | local bound                                         |
| One meter with the web app | Show Usage, the status bar tooltip, the model route panel and `clawai --usage` show the same windows and wallet (`src/services/usage-refresher.ts`)                                                               | backend                                             |

Where the user sees it: [billing-usage-receipts](wiki/features/billing-usage-receipts.md). The routes and the refusal codes:
[API_CONTRACTS](API_CONTRACTS.md) ("Shared meter").

## Gaps against the program

The program asked for these. Status was found by searching `src/` for each behaviour on 2026-12-24.

| #   | Gap                                       | Required behaviour                                                                    | Status in the code                                                                                                            |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| E1  | No `entitlementRevision` in the snapshot  | Backend returns a monotonic revision; the extension binds cached state to it          | Open. No such field is read.                                                                                                  |
| E2  | No snapshot expiry or ETag                | Short TTL plus revalidation; an expired snapshot cannot unlock anything               | Open. The entitlements are read again on sign-in and on demand; no TTL or ETag handling.                                      |
| E3  | Cache not bound to the backend origin     | Bind a snapshot to subject, workspace, account epoch, backend origin and revision     | Partly. Sessions are stored per backend origin and the account epoch rejects late writes; there is no snapshot cache to bind. |
| E4  | No per-window remaining and reset display | Show remaining per window and the exact server `resetAt`                              | Partly. `remaining` and `periodKey` are shown; no reset timestamp is read, and the refusal text says when a window resets.    |
| E5  | No per-request bounds from the backend    | Apply server-returned `maxOutputTokens` and allow-lists                               | Open. No such field is read.                                                                                                  |
| E6  | No explicit offline policy                | Local-only work continues offline; paid cloud work fails closed after a bounded grace | Open. No offline grace logic; a failed request is reported as a failure.                                                      |
| E7  | No quota-warning UX                       | Warn at configurable thresholds; offer upgrade or manage-plan                         | Open. No warning threshold exists; the refusal itself carries the upgrade link.                                               |
| E8  | Restriction reasons not surfaced          | Map backend codes to clear, localized copy                                            | Done. `src/core/limit-refusal.constants.ts` and the status-bar and chat notices (12 locales).                                 |
| E9  | Telemetry not reconciled                  | Treat backend-reported usage as truth; keep local counting as an estimate for UX only | Done for receipts (`source: 'reported'` wins); the local count stays an estimate otherwise.                                   |

Whether the platform side of the program (its phases 08 and later) has shipped, and whether the open rows above are still
wanted: _Unknown - ask the owner and record the answer._

## Tests

- `tests/integration/backend-client.test.ts` and `tests/integration/backend-session-lifecycle.test.ts`: the contracts and session handling.
- `tests/unit/token-telemetry.test.ts`: estimated and reported receipts.
- `tests/unit/request-admission-service.test.ts`: account switch and wrong workspace.
- `tests/unit/runtime-run-budget.test.ts`, `tests/unit/runtime-run-service-security.test.ts`: the local run bound.
- Not covered because the behaviour does not exist: stale snapshot, offline paid request, reset timestamps, quota-warning thresholds (rows E1 to E7).

## Delivery constraints for this repository

- `npm run check` is the gate: format, locale check, lint, typecheck, path scan, surface inventory, package audit, then the
  unit tests with coverage and the build ([TESTING](TESTING.md)).
- 85 percent branch, function, line and statement coverage on the listed files.
- Every user-visible string is translated in the 12 locales.
- Every main-bound change is a release with a new minor version ([PUBLISHING](PUBLISHING.md)).
- This repository never imports from the platform repository. Contracts are duplicated on purpose and checked with zod at the
  HTTP boundary.

Review when: a quota, plan or credit route changes, or one of rows E1 to E7 is implemented. Last verified: 2026-12-24.
