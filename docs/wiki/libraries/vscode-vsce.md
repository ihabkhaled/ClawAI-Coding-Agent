# @vscode/vsce

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^4.1.1`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 0 files - no import found. It may be a CLI, a type package, a plugin loaded by configuration, or unused.
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Builds the VSIX and publishes to the Marketplace.

## How we use it

`scripts/package-extension.mjs` builds the package, `package:audit` uses `vsce ls`, and the release workflow runs `npx --yes @vscode/vsce publish --skip-duplicate` (not version-pinned there).

## Pitfalls and incidents

1.116.0 pinned patched `glob` and `minimatch` through `overrides`; 1.145.0 keeps only the `minimatch` one (`^11.0.10`), because vsce 4 no longer uses `glob`. 1.145.0 moved vsce to 4.1.1 and `semver` to 7.8.6 to clear advisories.

## Upgrade and security notes

- 2026-12-22 (1.145.0): 3.9.2 to 4.1.1. Version 3 pulls in `cheerio` 1.2.0, the latest one, which needs `parse5` 7 and
  `css-what` 6; both had advisories and no patched release in range. Version 4 dropped `cheerio` and takes `parse5` 8.
  Rejected: forcing new majors under `cheerio` through `overrides`, which it was not written for.
- Version 4 needs Node 22 or newer, as this repository does. 130 packages left the lockfile.
- Checked: 3.9.2 and 4.1.1 packaged the same tree into the same 664 files with identical bytes.
- `overrides` keeps `minimatch` at 11 for vsce, so the upgrade downgrades nothing.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
