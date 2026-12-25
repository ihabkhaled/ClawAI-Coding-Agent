# CI runs the 55 screen control misuse cases (1.160.0)

- **Date:** 2026-12-25. **Requester:** the owner, through the release lead.
- **Why (business and product):** screen control is released on by default only if all 55 misuse tests pass in an
  isolated machine. They had passed only in a local lab.
- **Before:** the CI job ran the cases only when the default was already on, so CI had never run them.
- **After:** the job runs them on every push and pull request on an `ubuntu-24.04` runner under xvfb, then
  `desktop-release-gate.mjs proof` demands 55 of 55 with nothing skipped or failed. The package job needs it.
  `DESKTOP_SCREEN_RELEASED` stays `false`.
- **Technical:** a placeholder test that was skipped wherever Docker works is now declared only without Docker; the
  lane deletes old reports before a run; actions in this job are pinned to commit SHAs.
- **Cost of the choice:** a failing or flaky case now blocks every release. Removing that needs a code change, on
  purpose.
- **Tests actually run:** the lane in a local throwaway container (all 55 cases, 66 vitest tests and the editor test,
  none skipped, then `proof` exit 0); the desktop, docs index, wiki and security-check unit tests (233 passed); `tsc`.
  The GitHub job itself had not run when this was written.

## Then, to switch it on (a second change)

Only after the job is green: `DESKTOP_SCREEN_RELEASED = true`, the `desktopUse.enabled` fallback in
`desktop-screen-feature.ts` to `true`, declare the `clawAI.desktopUse.*` settings in `package.json` with their texts in
every language, and update the tests and documents that assert the off defaults. Users also need a published image
pinned in `src/core/desktop-image.constants.ts` and the admin setting `agent.desktopControlAllowed` on.
