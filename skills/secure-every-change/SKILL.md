---
name: secure-every-change
description: The security and performance pass every change, patch and feature goes through before it is called done - dependency, code and secret scanning, vulnerability research, threat and abuse cases, penetration-style tests, stress and performance checks, and patching what they find. Use on every change in this repository, without being asked.
---

# Secure every change

Security is checked on every change, not at release time. The owner's standard
(2026-11-28): very high security and performance, every scenario covered, no red
scanner left open. This skill is the procedure; `docs/RULES.md` rule 14b makes it
mandatory; `npm run security:check` runs the automatic part.

## When to use

- Every change: a feature, fix, refactor, dependency bump, workflow or docs change
  that touches commands, network, files, auth, tools, the webview or the release.
- Whenever GitHub shows a code-scanning, Dependabot or secret-scanning alert, or a
  Security scan / CI security job is red.
- Before every `npm run ship`.

## When NOT to use

- A typo or formatting-only change in prose: run `npm run security:check` once and
  record `security delta: none, because <reason>`.
- As a substitute for the release gates: `npm run ship` still runs everything.

## Procedure

1. **Scan.** `npm run security:check` (`scripts/security-check.mjs`) - npm audit over every
   dependency (moderate and above), gitleaks over a copy of every file git could commit, and
   the open GitHub code-scanning, Dependabot and secret-scanning alerts (through `gh api`).
   Every FAIL is fixed in this change and the command exits 1; a SKIPPED line (gitleaks not
   installed, or `gh` not signed in) is reported as skipped, never as passed.
2. **Research the change's attack surface.** List what the change touches (input,
   workspace content, model output, network, shell, files, secrets, webview, IPC,
   backend contract, release). For each, look up current advisories for the
   libraries involved (GitHub Advisory Database, OSV, the library's changelog) and
   the OWASP LLM / agentic / API risks that apply. Write the threats in the commit
   message, the pull request if there is one, or the change record. For every allow list or switch the change reads, name who can
   write each of its inputs: the user, the server, a workspace file, a model, a web
   page. Anything a repository, model or page can write must not widen access
   (`docs/RULES.md` rule 20). Also ask whether an entry can be read two ways (IPv6
   with a port, a trailing dot, upper case) and whether a listed name can later
   resolve somewhere else.
3. **Write the abuse tests first.** For each threat, a test that tries it: prompt
   injection in tool output and files (including hidden markup, zero-width and bidi
   characters, encoded text), path traversal and symlinks, command and argument
   injection, SSRF and private addresses, oversized and malformed input, ReDoS,
   replay and duplicates, secret leakage into logs, prompts, receipts and errors.
   For anything that starts a program: plant `git.exe`, `npx.cmd` or `node.cmd` (harmless
   copies) in the project folder and prove they never run, with the Windows variable unset
   in your own shell (`env -u NoDefaultCurrentDirectoryInExePath`), or the shell hides the
   hole (`docs/RULES.md` rule 23).
   Fake secrets come from `tests/helpers/fake-secrets.ts` only (rule 14a).
4. **Penetration-style trial.** Run the feature the way an attacker would, through
   its real entry point (headless CLI, the panel, the SDK), with the hostile inputs
   from step 3. Any unauthorised side effect is a blocking failure, even when the UI
   says it was refused. Judge a refusal by what the other side received, not by what
   the caller returned. For a change to how the extension connects, also run the
   built code under the editor's own proxy module in plain Node (`memory/README.md`,
   "The tool sent the request, then refused it"); that opens no window.
5. **Stress and performance.** Any new pattern or loop that reads text from a file,
   a page, a model or a command gets a case in `tests/unit/hostile-text-speed.test.ts`
   (200,000 characters, under a second). A trailing `x+$`, a leading unbounded class
   before a literal, and `\s*` across lines are all quadratic; use
   `src/core/trim-characters.ts`. A wildcard pattern from outside goes through
   `src/core/wildcard-matcher.ts`, never into a regular expression; a regular
   expression written by a model runs inside `withinSearchTimeLimit`.
   For anything on a hot path (streaming, tool calls,
   context assembly, file reads, the webview), measure before and after: latency,
   memory, output size, number of calls. Bounded loops, bounded buffers, timeouts on
   every external call. Record the numbers.
6. **Patch and recheck.** Fix the root cause (never weaken a test, a rule or a
   scanner; never allowlist a real finding), rerun steps 1, 3 and 4.
7. **Record.** CHANGELOG entry and the feature page in `docs/wiki/features/` say what
   was tested, with real commands and results. A false positive is dismissed on
   GitHub with its reason, and the reason is written down.

## Tools in this repository

| Tool                                             | Where                                                                                                                    | What it catches                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `npm run security:check`                         | local, any time                                                                                                          | dependency advisories, local secrets, open GitHub alerts |
| gitleaks 8.24.3                                  | pre-commit (staged), pre-push (outgoing), Security scan workflow (pushes, pull requests, weekly full history, on demand) | secrets                                                  |
| npm audit, all dependencies                      | pre-push, Security scan workflow                                                                                         | vulnerable packages, development tools included          |
| secret-shaped literal scan of the outgoing diff  | `npm run ship` / `npm run preflight` (`SECRET_SHAPES` in `scripts/ship-lib.mjs`)                                         | what GitHub push protection would refuse (GH013)         |
| OSV-Scanner 2.7.1                                | Security scan workflow                                                                                                   | vulnerabilities from the OSV database                    |
| CodeQL (default setup)                           | GitHub, every push                                                                                                       | code vulnerabilities (injection, ReDoS, workflows)       |
| Dependabot alerts and security updates           | GitHub                                                                                                                   | vulnerable dependencies, update PRs                      |
| eslint-plugin-security, typescript-eslint strict | `npm run lint`                                                                                                           | unsafe code patterns                                     |

Security lint rules that stay off, and why: `detect-object-injection` and
`detect-non-literal-fs-filename` report nearly every index and file read;
`detect-unsafe-regex` and `detect-non-literal-regexp` judge a pattern by its
shape (44 and 21 reports on 2026-11-29, while timing found other, real ones, now
fixed); `detect-possible-timing-attacks` reported seven ordinary comparisons
(`eslint.config.mjs` lists every security rule that is on, and says why the rest are not).

GitHub also runs secret scanning and push protection at push time. This repository has no
Dependabot configuration file: Dependabot is alerts and security-update pull requests only.

## Failure modes

- Calling a SKIPPED scanner a pass, or a mocked test live evidence.
- Dismissing an alert without a written reason, or allowlisting to get green.
- Testing only the happy path: every input boundary needs a hostile case.
- Fixing the symptom a scanner names instead of the root cause.
- Upgrading a linter together with feature code: it hides real findings in noise.

## Definition of done

- [ ] `npm run security:check` exits 0, or every FAIL is fixed and every SKIPPED is named.
- [ ] Threats for the change are written down and each has a test that tries it.
- [ ] The penetration-style trial ran through the real entry point; results recorded.
- [ ] Hot paths measured before and after; nothing unbounded.
- [ ] GitHub shows no open code-scanning, Dependabot or secret-scanning alert.
- [ ] CHANGELOG and the feature page record what was tested and how.

Related: `skills/handle-a-secret-alert/SKILL.md`, `docs/SECURITY.md`,
`docs/THREAT_MODEL_RUNTIME_V2.md`, `memory/README.md`.

## Review when

- `scripts/security-check.mjs`, `.github/workflows/security-scan.yml`, `.gitleaks.toml`, the security rules in
  `eslint.config.mjs`, or the hooks in `.githooks/` change, or a new scanner is added.

Last verified: 2026-12-24 against version 1.148.0.
