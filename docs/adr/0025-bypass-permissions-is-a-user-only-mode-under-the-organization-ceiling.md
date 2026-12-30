# 0025. Bypass permissions is a user-only mode under the organization ceiling

Status: accepted, 2026-12-29 (1.171.0). Extends [ADR 0003](0003-permission-modes-under-an-organization-ceiling.md).
Written down 2026-12-30, after the release.

Requested by the owner ([change record](../changes/2026-12-29-bypass-permissions.md)).

## Why

- **Business and product:** the owner wants a mode that does the work without stopping to ask.
- **Technical:** `BYPASS_PERMISSIONS` was only an alias of Autonomous Scoped in the policy code.

## Decisions

1. Bypass is switched on only by the person: a warning, confirmed in the panel where it was picked (1.176.0). A
   workspace or folder setting cannot switch it on.
2. Any organization ceiling rules it out, and so does a policy that is not known yet (`src/core/bypass-permissions.ts`).
3. It does not lift Workspace Trust, secret-path or workspace-boundary denials, or any policy deny.
4. Desktop actions still ask (1.171.0). A written `requireApproval` still asks, on the older run path too (1.173.0).
5. Paid media still asks ([ADR 0027](0027-approvals-ask-less-and-paid-media-always-asks.md), 1.178.0).
6. The Plan agent overrides it.

## Consequences

- With Bypass on, a hostile web page that reaches a conversation can cause damage, leaks or cost. The warning says so.
- Tests: `tests/unit/approval-findings.test.ts`, `tests/unit/permission-modes-behaviour.test.ts`,
  `tests/unit/permission-choice-confirm.test.ts`.
