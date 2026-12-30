---
name: ship-to-main-safely
description: Push the coding agent to main only after the local Linux preflight, then watch split CI and the triggered Release workflow until both are green.
---

# Ship to main safely

Never push to `main` by hand. Use `npm run ship`.

## When to use

Pushing the coding agent to `main`.

## When NOT to use

The change stays local or on a branch that does not target `main`.

## Procedure

1. Commit normally. The repository pre-commit hook automatically prepares the
   next delivery minor and stages the aligned version metadata. Never use
   `--no-verify`.
2. Keep the tree clean and run `npm run preflight` (all checks, no push) or `npm run ship`
   (the same checks, then the push, then the watch). Docker must be running.
3. `scripts/ship.mjs` runs, in this order and stopping at the first failure:
   1. the tree is committed (a CRLF-only phantom change is ignored) and `origin/main` has no
      commit you lack (`git pull --rebase` first otherwise);
   2. the version check: tag `v<version>` is free on the remote and the version is exactly one
      minor above the commit's parent (`scripts/ship-lib.mjs`, `releaseGateProblems`), so
      **one commit per ship**: stacked commits pushed together turn the CI Version job red
      (`docs/CI_FAILURES.md` row 18);
   3. the outgoing diff (`git diff origin/main..HEAD`) has no secret-shaped literal GitHub push
      protection would refuse (GH013); build test tokens from joined parts;
   4. the Linux gate: `git archive HEAD` in a `node:<.nvmrc>-bookworm` container (`skills/bump-node`) as an unprivileged
      user: `npm ci --ignore-scripts`, `npm run l10n:build` plus a diff, `npm run check`,
      `npm audit --omit=dev --audit-level=high`;
   5. (ship only) the push through the `gh` credential helper to `main`; the pre-push hook
      runs `npm audit --audit-level=moderate` and gitleaks on the outgoing commits;
   6. (ship only) a watch of `gh run list` for up to 40 minutes until CI and Release are both
      complete: a red run prints its failed log tail; a run cancelled by a newer push to
      `main` is reported as superseded, not red.
4. GitHub CI runs split jobs in parallel: Version, Quality, Unit and coverage,
   Extension host (`xvfb-run -a npm run test:host`, which retries once inside
   `scripts/run-extension-tests.mjs`), Webview end-to-end (`npm run test:playwright`), and
   Runtime dependency audit. The gate cannot run the last two; run them first when you changed
   `media/`, `src/webview/` or anything that registers a command: `npm run test:host:container`
   and `npm run test:vscode:container` test the working tree under Linux (steps and the engine-floor run:
   `skills/run-the-editor-lanes/SKILL.md`).
5. **Package VSIX runs last** and depends on every gate. It creates the VSIX,
   checksums, SBOMs and provenance and uploads the exact release artifact.
6. A successful CI push on `main` triggers Release. Release verifies the final
   artifact, creates the GitHub Release, and publishes the same VSIX to the
   Visual Studio Marketplace. Marketplace publication is required. If it fails
   partway, re-run that Release run on GitHub: it resumes only for the same commit.
7. Do not report done until both workflows are terminal green.
8. Then read the open code-scanning alerts (`npm run security:check`): CodeQL runs after the push and does not turn
   the ship red. An alert this push opened is fixed at once.

Who waits while a release runs, and which version to check: `docs/RULES.md` 38.

If a gate is red, fix it before doing unrelated work. Do not commit generated
`builds/` release artifacts; CI owns release artifact generation.

## Failure modes

- Calling it done while Release is still running.
- A red gate left while other work continues.
- Marketplace publication skipped.
- Starting `npm run ship` with Docker off, a dirty tree, or a tree behind `origin/main`: it stops
  before doing anything.
- A push that hangs with no output on Windows: the plain credential manager waits on a hidden
  prompt; `ship` avoids it with the `gh` helper, so do not push by hand.
- `npm run supply-chain` refuses a dirty tree (`scripts/generate-supply-chain.mjs`); commit first.

## Definition of done

`npm run ship` finished, both CI and Release workflows are terminal green and nothing generated under `builds/` was committed.

## Review when

- `scripts/ship.mjs`, `scripts/ship-lib.mjs` (`CONTAINER_SCRIPT`), a workflow in `.github/workflows/` or a hook
  in `.githooks/` changes, or a row is added to `docs/CI_FAILURES.md`.

Last verified: 2026-12-24 against version 1.148.0.
