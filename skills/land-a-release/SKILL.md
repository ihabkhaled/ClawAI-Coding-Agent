---
name: land-a-release
description: Ship every ClawAI Coding Agent main-bound batch as an automatically versioned delivery release with final-after-gates packaging and Marketplace publication.
---

# Land a release

Every main-bound change is a release.

## When to use

A coherent main-bound batch is ready to become a delivery release.

## When NOT to use

You only need to build a local VSIX or run a gate; use `ship-to-main-safely` for the push mechanics.

## Procedure

1. Commit the coherent batch normally, as one commit per ship. The pre-commit hook
   (`npm run version:ensure`) sets exactly the next delivery minor and aligns
   `package.json`, `package-lock.json`, the README version sentence and a `CHANGELOG.md`
   heading.
2. Replace the one-line placeholder in that `CHANGELOG.md` section with useful user-facing
   notes (the Release workflow publishes that section as the GitHub Release notes and
   fails when it is missing), and add engineering detail to
   `docs/releases/DETAILED_CHANGELOG.md` when warranted. Write both files with LF line endings.
3. Run `npm run ship` (`npm run preflight` runs the same checks without pushing); never
   bypass hooks or push main manually. Details: `skills/ship-to-main-safely`.
4. CI runs the split validation lanes. Packaging waits for all of them.
5. The final CI package job (`npm run package`, `npm run supply-chain`, checksum check)
   creates the versioned VSIX plus checksum, CycloneDX, SPDX and provenance files and
   uploads one artifact, `clawai-coding-agent-release`.
6. Release starts only after a successful CI run for a push to `main` of this repository.
   It verifies every checksum and that the provenance names that commit, creates
   `v<version>` and the GitHub Release (or, when the release already exists, uploads the
   files again with `--clobber`), and publishes the same VSIX to the Visual Studio
   Marketplace with `VSCE_PAT` (required) using `--skip-duplicate`.
7. Verify CI green, Release green, the GitHub Release, and the Marketplace
   publication step. Open VSX (`ovsx publish --skip-duplicate`) runs only when
   `OVSX_PAT` is configured.

Generated release assets are not committed to source control. A version is
immutable once published; a fix is another delivery minor.

If Release fails partway (a store or network error after the tag exists), re-run the
failed Release run on GitHub. It resumes only when the tag `v<version>` already names the
same commit; a tag on another commit stops it (`docs/PUBLISHING.md`, "When publishing fails partway"). 8. Install the published VSIX in the everyday editor and ask for a window reload (docs/RULES.md rule 34). Before step 3, one
signed-in run in the real editor lane has passed (rule 35).

## Failure modes

- Reusing a published tag: a fix is another delivery minor.
- Pushing main by hand or bypassing hooks.
- Committing generated release assets.
- Several commits pushed together: CI compares the head with its parent only, so only the
  first commit carries the bump (`docs/CI_FAILURES.md` row 18).
- A `CHANGELOG.md` with CRLF endings: the check looks for the heading followed by a bare line
  feed (row 19).

## Definition of done

CI and Release are green, the GitHub Release exists and the Marketplace publication step succeeded.

## Review when

- `.github/workflows/ci.yml` or `release.yml` changes a job, an artifact name or a publish step, or
  `scripts/ensure-release-version.mjs` changes what it edits.

Last verified: 2026-12-24 against version 1.148.0.
