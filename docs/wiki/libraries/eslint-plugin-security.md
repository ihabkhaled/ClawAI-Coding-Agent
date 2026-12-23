# eslint-plugin-security

<!-- akinator:generated:begin -->
<!-- Facts extracted from the manifests and the source tree. This block
     is rewritten on every run; write outside it. -->

- **Ecosystem:** npm
- **Version:** `^4.0.1`
- **Kind:** dev
- **Declared in:** `package.json`
- **Used in:** 1 file
  - `eslint.config.mjs`
- **Decisions and incidents:** none recorded
- Regenerate with: `python skills/akinator/scripts/extract_libraries.py --write`

<!-- akinator:generated:end -->

## Why this library

Static checks for risky patterns such as child-process use, eval and unsafe buffers.

## How we use it

`eslint.config.mjs` sets nine `security/*` rules to `error` (bidi characters, buffer noassert, child process, disable-mustache-escape, eval, new Buffer, no-csrf-before-method-override, non-literal require, pseudoRandomBytes) and two to `off`: `detect-object-injection` and `detect-non-literal-fs-filename`, which are almost all noise here. The reason is in `skills/secure-every-change/SKILL.md`.

## Pitfalls and incidents

A new `child_process` use is reported; spawning goes through the audited runner (see cross-spawn).

## Upgrade and security notes

Dev dependency `^4.0.1`. After a bump run `npm run lint`. Whether the two disabled rules should come back: _Unknown - ask the owner and record the answer._

Review when: the dependency is bumped, removed or its imports move.
Last verified: 2026-12-24 against version 1.148.0.
