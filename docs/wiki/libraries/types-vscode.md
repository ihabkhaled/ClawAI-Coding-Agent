# @types/vscode

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^1.106.0`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 0 files - no import found. It may be a CLI, a type package, a plugin loaded by configuration, or unused.
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

The typings of the VS Code extension API. They are kept equal to the engine floor (`engines.vscode`), so a call to an API newer than the floor does not compile and cannot reach a user on the floor version.

## How we use it

Types only; nothing imports it at run time.

## Pitfalls and incidents

`npm run package:audit` fails when `@types/vscode` and `engines.vscode` differ.

## Upgrade and security notes

- 2026-11-28 (1.122.0, owner decision): raised from `^1.98.0` to `^1.106.0` together with `engines.vscode`, and locked at 1.106.0. Before, the lock held 1.125.0, which is above the floor, so the compiler accepted APIs a 1.98 user did not have.
- Raise both together. `npm run package:audit` fails when the two differ.

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
