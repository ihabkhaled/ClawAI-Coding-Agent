---
name: version-every-change
description: Every main-bound ClawAI Coding Agent change is a delivery release. Ensure one automatic minor bump, aligned metadata, CI packaging, GitHub Release and Marketplace publication.
---

# Version every main change

Every change that reaches `main` ships a new extension release. There is no
"normal main update" that reuses an already-published version.

## When to use

Any change that will reach `main`.

## When NOT to use

The change never leaves a local experiment or branch.

## Procedure

## Version rule

- Delivery version: advance the second SemVer component and reset patch to zero.
- Example: `1.90.0 -> 1.91.0 -> 1.92.0`.
- One coherent main-bound batch gets one bump.
- Reusing an existing `v<version>` tag is a hard failure.

## Automatic commit hook

The repository owns `.githooks/pre-commit`. Local installs enable it through
`scripts/install-git-hooks.mjs` (the package `prepare` script).

Before a commit, the hook runs:

```bash
node scripts/ensure-release-version.mjs --stage   # npm run version:ensure
node scripts/verify-version-bump.mjs --base origin/main   # npm run version:verify (base is origin/main outside CI)
```

then, when `gitleaks` is installed, a secret scan of the staged change.

The ensure step derives the required version from `origin/main` (then `HEAD^1`, then the
working copy when there is no remote), updates `package.json`, both root version fields in
`package-lock.json`, the line starting `Version <x.y.z> delivers` in `README.md`, and
inserts a placeholder `## <version>` section into `CHANGELOG.md` if it is missing. It stages
only those four files. A version already above the required one is an error, not a silent
downgrade. Never bypass the hook.

The verify step fails unless: the version is the parent's minor plus one with patch 0, the
lockfile fields match, `CHANGELOG.md` has a `## <version>` heading followed by a bare line
feed, `README.md` names the version, and the tag `v<version>` is not on the remote.

CI independently runs `scripts/verify-version-bump.mjs` (its base is the pull request's
base branch, or `HEAD^1` on a push), so a missing or stale local hook cannot put an
unversioned change on main. Because a push is compared with its parent only, push one
commit per ship (`docs/CI_FAILURES.md` row 18).

## Release artifact rule

Generated release files are **not committed inputs** anymore. CI runs independent
version, quality, unit/coverage, extension-host, Playwright and dependency-audit
jobs in parallel. Only after all are green does the final package job create the
VSIX, checksums, SBOMs and provenance and upload one release artifact.

A successful push CI on `main` triggers the Release workflow. It downloads that
exact artifact, verifies its hashes and source commit, creates `v<version>` and
the GitHub Release, then publishes the same VSIX to the Visual Studio Marketplace.
`VSCE_PAT` is required. Open VSX remains optional via `OVSX_PAT`. A failed Release is re-run
on GitHub and resumes only when the tag already names the same commit.

## Definition of done

A main-bound change is done only when CI and Release are green, the GitHub Release
exists, and the Marketplace publish step succeeds.

## Failure modes

- A reused `v<version>` tag is a hard failure.
- Bypassing the pre-commit hook; CI re-verifies the bump anyway.
- Committing generated release files.
- Stacking several commits and pushing them together: only the first carries the bump.
- A `CHANGELOG.md` saved with CRLF endings: the heading check then fails although the heading is there
  (`docs/CI_FAILURES.md` row 19).

## Review when

- `.githooks/pre-commit`, `scripts/ensure-release-version.mjs`, `scripts/verify-version-bump.mjs` or the
  `release.yml` tag rule change.

Last verified: 2026-12-24 against version 1.148.0.
