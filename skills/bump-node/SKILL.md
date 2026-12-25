---
name: bump-node
description: Change the Node.js version this repository builds with, after a Node security release or a line upgrade. The version is written once, in `.nvmrc`.
---

# How to bump Node here

`.nvmrc` holds one exact release. Every `setup-node` step reads it (`node-version-file`), and so does the
image of the `npm run ship` / `preflight` gate (`CI_NODE_IMAGE` in `scripts/ship-lib.mjs`).

## When to use

Node published a security release for the pinned line, or the project moves to another line.

## When NOT to use

`engines.node` in `package.json`: it says which Node the editor, the CLI and the SDK need on a user's
machine. This repository does not ship that Node, so a bump here does not move it.

## Procedure

1. Read <https://nodejs.org/dist/index.json> and take the newest release of the line; check the
   `security` flag and the security announcement.
2. Write that exact `x.y.z` to `.nvmrc`. Edit no workflow, script or Dockerfile.
3. After a security release, raise the line's floor in `SECURITY_FLOORS`
   (`tests/unit/node-version-source.test.ts`), so an older release can never come back.
4. Check the image exists: `docker manifest inspect node:<x.y.z>-bookworm`.
5. Run `npx vitest run tests/unit/node-version-source.test.ts tests/unit/ship-lib.test.ts`.
6. Update the version written as history in `docs/adr/0008-ship-gate-ci-parity.md` and ship with
   `npm run ship`, which runs the gate on the new image.

## Failure modes

- A literal version in a workflow, script or Dockerfile: the unit test names the file and line.
- A major line without a floor: add it to `SECURITY_FLOORS` first.
- A new line that VS Code or a native module does not support: run the editor lanes too.

## Definition of done

`.nvmrc` changed, the two tests pass, and CI and Release are green.

## Review when

- The workflows, `scripts/ship-lib.mjs` or the version test change.

Last verified: 2026-12-24 with Node 22.24.0.
