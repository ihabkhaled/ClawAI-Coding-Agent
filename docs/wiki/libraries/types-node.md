# @types/node

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^24.0.0`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 0 files - no import found. It may be a CLI, a type package, a plugin loaded by configuration, or unused.
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Type declarations for Node APIs.

## How we use it

Types only.

## Pitfalls and incidents

It is `^24.0.0` while `engines.node` is `>=22.13.0` and CI and `npm run ship` use Node 22. An API that exists only in Node 24 would typecheck and fail at run time. This is a risk, not a recorded incident.

## Upgrade and security notes

Dev dependency `^24.0.0`. Why 24 types for a Node 22 floor: _Unknown - ask the owner and record the answer._

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
