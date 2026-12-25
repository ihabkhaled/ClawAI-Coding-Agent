# Sandbox, redaction and secret handling

> Commands the agent runs can be confined to a sandbox, and secrets are masked or kept out of every place they could leak.

## Business why

- The extension is a client of the ClawAI backend. The backend holds provider keys; the extension must never store provider API keys ([PRODUCT](../../PRODUCT.md), non-goals) and must not leak the user's own credentials to a model or a log ([SECURITY](../../SECURITY.md)).
- Release blockers named in the threat model include secret leakage, path escape and RCE ([THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md)). A leak is a trust and compliance risk for a paid platform.
- Revenue or enterprise-deal value of the sandbox: _Unknown - ask the owner and record the answer._

## Product why

- User problem: the agent runs commands that can read `~/.ssh` or reach the network; logs, exports and feedback reports can carry tokens.
- Who: every user; organizations that require confinement.
- How it shows up:
  - Settings, all machine scope: `clawAI.commandSandbox.mode` (`off`, `auto`, `bubblewrap`, `seatbelt`, `docker`; default `auto`), `clawAI.commandSandbox.dockerImage` (default empty),
    `clawAI.commandSandbox.allowNetwork` (default `false`), `clawAI.commandSandbox.allowedHosts` and `clawAI.commandSandbox.deniedHosts` (both default empty).
  - Command line: `--sandbox <mode>` ([HEADLESS](../../HEADLESS.md)); SDK: `createCommandSandbox` (`src/sdk/command-confinement.ts`).
  - The sandbox is on by default (`auto`). When a command fails because the sandbox kept the network off, refused a write, or could not start, the result carries a `blocked` note for the model and the person is asked once per window whether to allow network or turn the sandbox off (`src/core/command-sandbox-blocked.ts`, `src/infrastructure/command-sandbox-notice.ts`). Nothing is rerun outside the sandbox.
  - The "no sandbox works on this computer" warning appears only when the person set the mode themselves.
  - Every command result reports which `sandbox` ran it.
  - The diagnostic report says what isolation the machine can give, "including none" (1.35.0).
  - Masking in logs, transcripts, diagnostics, feedback, telemetry spans, terminal output and CLI output.
  - A commit that contains a key is refused (staged secret scan).
  - Secret-looking files (`.env`, key files, `passwords.csv`) are never read, mentioned or attached ([guide](../../guide/privacy-and-security.md)).
- Acceptance: a named mechanism the host lacks stops the command; it is never silently downgraded.

## How it works

Key files:

- Sandbox: `src/core/command-sandbox.ts`, `src/core/command-sandbox-wrappers.ts`, `src/core/command-sandbox.constants.ts`, `src/infrastructure/command-launch-plan.ts`, `src/infrastructure/command-sandbox-host-probe.ts`, `src/infrastructure/vscode-command-sandbox.ts`, `src/infrastructure/bounded-command-runner.ts`, `src/infrastructure/sandboxed-background-launch.ts`.
- Redaction: `src/core/redaction.ts` (key names, bearer, Basic and Digest schemes, URL userinfo, sensitive query parameters, OAuth `code`, cookie headers, private key blocks, JWT shape, vendor key formats, `NAME_TOKEN=value` assignments).
- Environment: `src/core/inherited-environment.ts` and `src/core/inherited-environment.constants.ts` (an allowlist: `PATH`, `HOME`, `APPDATA`, `XDG_*` and a few more).
- Job secrets: `src/core/job-secrets.ts`, `src/core/job-secrets.constants.ts` (names `^[A-Z][A-Z0-9_]{0,63}$`, up to 20, value up to 8,192 bytes, values under 4 characters are not scrubbed, names such as `PATH`, `NODE_OPTIONS` are forbidden).
- Staged secret scan: `src/core/staged-secret-scan.ts`.
- Path and write guards: `src/core/workspace-path-policy.ts`, `src/sdk/write-scope.ts`, `src/core/git-hardening.ts`.
- Attachment name screen: shared credential-name predicate (SECURITY.md).

Sandbox behaviour:

- `auto` picks bubblewrap on Linux, sandbox-exec (seatbelt) on macOS, else docker if an image is set; it reports `none` when nothing exists. On Windows `auto` reports none rather than calling a job object isolation.
- Credential directories are hidden: `.ssh`, `.aws`, `.azure`, `.gnupg`, `.kube`, `.docker`, gcloud and gh config, `.netrc`, `.npmrc`, `.pypirc`, `.git-credentials`.
- Docker mounts the workspace at `/workspace` with a pids limit of 512 (`CONTAINER_PIDS_LIMIT` in `src/core/command-sandbox.constants.ts`).
- Since 1.148.0, under bubblewrap a command with the network off can no longer reach Docker or other local sockets under `/run` (CHANGELOG 1.148.0).
- Runner and remote-control commands go through the same launcher (1.87.0): an allowlisted environment instead of the editor's, and the sandbox setting, refused when a required sandbox is missing.

Secret handling rules:

- Environment is an allowlist, not a denylist, because the set of credential variables is unbounded.
- Tokens and secrets live in SecretStorage (MCP OAuth tokens, telemetry headers), or in memory only (runner tokens shown once). Never in settings or files ([SECURITY](../../SECURITY.md)).
- A routine's secrets are exported only to `workspace.command` children and any occurrence of a value (or its base64 or URL-encoded form) in command output becomes `[REDACTED]` ([HEADLESS](../../HEADLESS.md), SDK section).
- Artifact publishing scrubs twice on the exact bytes sent ([THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md)).

## Decisions

- Named mechanism or refusal, no silent downgrade. Why: a user who requires a sandbox must not get an unsandboxed run. Rejected: fall back to off. ([THREAT_MODEL_RUNTIME_V2](../../THREAT_MODEL_RUNTIME_V2.md))
- Environment allowlist rather than denylist. Why: see above. `APPDATA` was added after `gh auth status` failed without it (code comment in `src/core/inherited-environment.constants.ts`; changelog 2026-08-15 "inherit the host config directories so gh, npm and docker work").
- Underscore counts as a boundary in assignment redaction, but `SECRETARY_NAME=Alice` is not redacted. Why: `env` output was passing unredacted; over-redaction makes logs useless (comment in `src/core/redaction.ts`).
- Organization policy is unsigned and only narrows; failing open is allowed for that one endpoint ([SECURITY](../../SECURITY.md)).
- Attachment screening is on the name, not the bytes; it stops accidents, not a determined user ([SECURITY](../../SECURITY.md)).

## History

- 2026-07-28: early releases reject unsafe model commands and screen paths (0.4.x).
- 2026-08-16: sub-agent diagnostics are redacted before they are written to disk.
- 2026-09-08: composer attachments are screened for credential-bearing names.
- 2026-09-10: 1.15.0 hides secrets such as `GITHUB_TOKEN=...` in logs, diagnostics and feedback (found while adding terminal references); 1.35.0 reports what isolation the host can give.
- 2026-09-11: headless runs stop handing the runner's own secrets to spawned commands (1.45.0: only node, npm and npx by default, `--allow-command` to add).
- 2026-09-29: 1.82.0 ships the optional sandboxed shell (docker, bubblewrap, seatbelt), network off by default.
- 2026-09-30: 1.85.0 stronger masking of keys, tokens and cookies in logs, exports, feedback and CLI output; 1.84.0 thirteen security fixes including secret masking.
- 2026-09-30: 1.87.0 runner commands use the same launcher and sandbox setting.
- 2026-10-01: 1.92.0 write scope also covers `.git`, alternate data streams and folder renames; post-command check removes new files in `.git` and directly beside the workspace. Changelog is explicit that commands are still not sandboxed unless the sandbox is on.
- 1.72.0: staged-secret check recognizes OpenAI and Anthropic keys (date _Unknown - ask the owner and record the answer._).

- 2026-11-29 (1.133.0): before, crafted text could freeze the editor for seconds to hours through secret hiding, the commit scan, parsers and policy wildcards; found by timing every pattern (owner: security first). Now each is linear or time-limited ([SECURITY](../../SECURITY.md)). Rejected: turning on the shape-guessing lint rules, which missed these and reported 65 others.

## Change 2026-12-05: database and quoted passwords

`redactText` now hides `PGPASSWORD` and `MYSQL_PWD` values, and a quoted secret value up to its closing quote. Before,
those database variables passed and a quoted value was cut at its first space. Why: `ssh.read` can bring server text to
the model. Redaction stays pattern based. Requested by the owner (coding agent wave, 2026-12-05). Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Change 2026-12-23: site rules, the offer and the CLI

- **What.** `allowedHosts` is now enforced, `deniedHosts` is new and wins, and both apply to bubblewrap and Seatbelt. A new installation on Linux or macOS is offered the sandbox once. The CLI has `--sandbox` and the SDK `createCommandSandbox`, with the same rules.
- **Why.** Business: customers ask what stops their data leaving. Product: "network on" was all or nothing. Technical: nothing enforced the host list.
- **Before.** A sandboxed command with network access reached any address. **After.** With any rule set, its only way out is a proxy in the extension that checks every connection.
- **How it fails.** Closed. If the proxy does not start, or a rule cannot be read, the command does not run or has no network. Docker gets no network when rules exist. `auto` with no mechanism still runs the command, says so in the result, and warns the user once per window.
- **Security.** Private, loopback and metadata addresses are refused even when listed, on the address actually dialled. Repository settings are ignored. Limits: [ADR 0014](../../adr/0014-command-sandbox-domain-rules-and-windows-options.md).
- **Not covered.** In the editor, `workspace.shell` scripts, agent terminals, gates and MCP servers run outside the sandbox. In the CLI, `clawai orchestrate` has no sandbox flags.
- **Not verified.** Nothing was run when this was written: no tests, no Linux, macOS or Docker host, no real editor.

## Tests and evidence

- Redaction (all under `tests/unit/`): `redaction.test.ts`, `redaction-mutation-kills.test.ts`, `privacy-secret-corpus.test.ts`.
- Secrets: `staged-secret-scan.test.ts`, `job-secrets.test.ts`, `runner-job-secrets.test.ts`, `bounded-command-runner.env.test.ts`.
- Sandbox: `command-sandbox.test.ts`, `command-sandbox-egress.test.ts`, `command-egress-policy.test.ts`, `command-egress-gate.test.ts`, `command-confinement.test.ts`, `command-sandbox-blocked.test.ts`, `command-sandbox-default.test.ts`, `headless-args-sandbox.test.ts`, `command-sandbox-wrappers.test.ts`, `command-sandbox-host-probe.test.ts`, `sandbox-capability.test.ts`, `vscode-sandbox-probe.test.ts`, `vscode-command-sandbox.test.ts`, `bounded-command-runner.sandbox.test.ts`, `structured-command-sandbox.test.ts`, `remote-command-loop.sandbox.test.ts`, `security-mcp-channel-sandbox.test.ts`.
- Live proof, as the audit states it ([audit F051](../../parity/AUDIT_F032_F055.md)): proven live with docker on Windows; bubblewrap and seatbelt are unit-tested only. The Runtime V2 doc adds that real sandboxes are not exercised by `npm run check` ([TESTING](../../TESTING.md)).
- A security pass after 1.99.0 reports "about 300 attack rounds" on the script screen, process watcher and code checker ([CHANGELOG](../../../CHANGELOG.md), 1.99.0). The rounds are described in [DETAILED_CHANGELOG](../../releases/DETAILED_CHANGELOG.md): 85 on browser and http, about 160 on shell, process watch and gates, 78 on agent team, knowledge, vision and task plan.

## Known gaps and risks

- Windows has no filesystem or network sandbox other than docker.
- Without the sandbox on, a command can read or write anywhere the user can (1.92.0 note).
- The post-command check cannot see a write into a deeper folder or to another drive (1.92.0).
- Screening of attachments cannot be extended by project config because the webview sends a filename with no workspace path ([audit F050](../../parity/AUDIT_F032_F055.md)).
- Post-turn redaction under zero retention and artifact page isolation are backend properties, untested from this repository.

## Open questions

- Decided 2026-12-24: the default is `auto`.
- _Unknown - ask the owner and record the answer._ Is a Windows-native sandbox planned? [ADR 0014](../../adr/0014-command-sandbox-domain-rules-and-windows-options.md) says which options to try first.
- _Unknown - ask the owner and record the answer._ Enterprise-deal value of the sandbox and masking.

## Review when

- A sandbox mechanism, a `clawAI.commandSandbox.*` setting or its default changes.
- `src/core/redaction.ts` gains or loses a pattern, or the inherited-environment allowlist changes.

Last verified: 2026-12-24 against version 1.148.0.

## Git after sandboxed commands (2026-12-24)

- **What.** Git that ClawAI starts itself, outside the sandbox, is compared with what the repository held before the first sandboxed command.
- **Before.** Only commits and git writes were compared. **After.** Reads, CI watch, worktrees, the write-scope revert and `gh` are too.
- **Why.** A sandboxed command can write `.git`; a planted filter or work tree would act outside the sandbox. Rule: [SECURITY](../../SECURITY.md).
