# Sensitive data

What this page is: the register of what is sensitive in this repository and in the extension, by name and place, never by
value; and the owner's answers on who rotates each secret. How to use it: read the generated register for what the scan
found, read [the security page](README.md#what-is-sensitive-names-and-locations-only) for the names the scan does not
see, and follow the handling rules when you touch one. Why: a public repository cannot tell a fake from a real key, so
no value is ever written down ([docs/RULES.md](../../RULES.md), rule 14a).

<!-- akinator:generated:begin -->

## Sensitive data register

Names and locations only - this page never holds a value.

### Secret-bearing environment variables

- `GH_TOKEN` - declared in `.github/workflows/release.yml`

### Secret-bearing files

- none present.

### PII-ish and credential fields in schemas

- `skills/akinator/scripts/akinator_coverage.py:335` `token` - credential
- `skills/akinator/scripts/akinator_scope.py:17` `token` - credential
- `skills/akinator/scripts/akinator_sensitive.py:355` `secret_files` - credential
- `skills/akinator/scripts/akinator_wiki.py:238` `secret` - credential

### Logging that mentions those fields

- `skills/akinator/scripts/akinator_sensitive.py:267`
- `tests/unit/code-gates-abuse.test.ts:177`
- `tests/unit/done-checks-run.test.ts:223`
- `tests/unit/done-checks-runner.test.ts:108`
- `tests/unit/process-watch-toolkit.test.ts:272`
- `tests/unit/task-plan-tool.test.ts:286`

### Handling rules

| Class      | Default handling                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------------- |
| credential | never log, never commit, encrypt at rest, redact in ledger, rotate on exposure                     |
| PII        | never log in clear, never commit real values, encrypt at rest, redact in ledger, delete on request |
| financial  | never log, never commit, encrypt at rest, redact in ledger, tokenise where possible                |
| health     | never log, never commit, encrypt at rest, redact in ledger, restrict access                        |

Regenerate with: `python skills/akinator/scripts/akinator_sensitive.py register --write`.
<!-- akinator:generated:end -->

## What the generated register misses

Checked against the tree on 2026-12-24 (the register is not edited here; the next run rewrites it):

- The release workflow also reads the repository secrets `VSCE_PAT` and `OVSX_PAT` (`.github/workflows/release.yml`);
  the register lists only `GH_TOKEN`. `GH_TOKEN` is the workflow's own `github.token`, also used in
  `.github/workflows/publish-wiki.yml`.
- The "PII-ish and credential fields" and "Logging" lists name files of the Akinator tools and unit tests that only
  mention the word `token` or `secret`; none of them holds a value.
- The credentials the extension keeps on a user's machine (session tokens, MCP tokens, telemetry headers, the failure
  report signing key) are in VS Code `SecretStorage`; their names are in [the security page](README.md).

## Who rotates each secret and how

Who rotates each secret and how: _Unknown - ask the owner and record the answer._

## Where secrets live in production

Where secrets live in production: _Unknown - ask the owner and record the answer._

## Who to tell after an exposure

Who to tell after an exposure: _Unknown - ask the owner and record the answer._

## Where the code and tests are

- Redaction of secrets in logs and output: `src/core/redaction.ts`, `tests/unit/redaction.test.ts`.
- Commit-time and push-time secret scans: `.gitleaks.toml`, `.githooks/pre-commit`, `.githooks/pre-push`,
  `.github/workflows/security-scan.yml`, `scripts/ship-lib.mjs` (`secretShapedAdditions`).
- Fake secrets in tests are built at run time: `tests/helpers/fake-secrets.ts`.
- The register tool: `skills/akinator/scripts/akinator_sensitive.py` (`python skills/akinator/scripts/akinator_sensitive.py register --write`).

Review when: a workflow starts reading a new secret, a new credential store is added, or the owner answers any of the
three questions above.

Last verified: 2026-12-24.
