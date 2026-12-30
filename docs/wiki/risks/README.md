# Risks

What this answers: open risks, owner, mitigation.

Part of the [project wiki](../index.md). One canonical home per fact - link to it, never copy it.
Current truth, history and future intent are kept apart and labelled.

## Which risks are open, who owns each, and what is the mitigation?

This is a register, not a plan. Each row cites its source. Read it with [Security](../security/README.md), which holds the controls, and [Drift](../drift/README.md), which holds the document conflicts.

How to read it:

- **Likelihood** and **Impact** are Low, Medium or High. They are this page's reading of the cited source on 2026-11-28. The owner has not confirmed them.
- **Owner** is a role named in the source. Where no source names one, the cell holds the gap marker.
- **Status**: `open` (known, not fixed), `mitigated` (a control exists), `accepted` (a document says the residual stays), `planned` (a future program, not built).

| Risk                                                                                                                                                                                                                                                                                                           | Likelihood | Impact | Owner                                            | Mitigation                                                                                                                                                                                                                                                                                        | Status    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| R1 Commands run unsandboxed where the computer has no sandbox. `clawAI.commandSandbox.mode` now defaults to `auto`, and Windows has no sandbox except docker ([threat model](../../THREAT_MODEL_RUNTIME_V2.md), [CHANGELOG 1.92.0](../../../CHANGELOG.md))                                                     | Medium     | High   | Owner decided 2026-12-24: the default is `auto`. | Command validation and allowlist, approvals, environment allowlist. With the sandbox on: credential folders hidden, network off. The open question is a Windows-native sandbox ([sandbox page](../features/sandbox-redaction-secrets.md))                                                         | mitigated |
| R2 Sandboxes and integrations are proven by unit tests only. Bubblewrap, seatbelt, real MCP servers, Jupyter kernels and `gh` flows are not exercised by `npm run check`; docker is proven live on Windows ([ROADMAP](../../ROADMAP.md), [TESTING](../../TESTING.md))                                          | Medium     | Medium | _Unknown - ask the owner and record the answer._ | A claim about them needs the host lane or a manual run recorded in a delivery report                                                                                                                                                                                                              | open      |
| R3 The 2026-09-30 backend routes (rewind, active run, artifacts, prompt routines, runner credentials, usage, policy guardrails) are covered by mocked tests only. Older-backend behaviour for rewind and deferred tools is unverified ([ROADMAP](../../ROADMAP.md))                                            | Medium     | Medium | _Unknown - ask the owner and record the answer._ | Mocked-fetch tests. `check:live` drives its own tool code, not the extension's executors. The client has no 404 fallback for those two                                                                                                                                                            | open      |
| R4 Controls that live in the backend cannot be tested here: channel webhook signature, artifact page isolation, post-turn redaction under zero retention ([threat model](../../THREAT_MODEL_RUNTIME_V2.md))                                                                                                    | Low        | High   | _Unknown - ask the owner and record the answer._ | The extension scrubs twice before publishing and refuses uploads under zero retention. The server half is stated as a backend property                                                                                                                                                            | open      |
| R5 Plugin publisher signatures default to `warn`, so an unsigned plugin installs with a warning. There is no revocation list or key-rotation protocol ([ADR 0006](../../adr/0006-plugin-publisher-signatures.md))                                                                                              | Medium     | Medium | _Unknown - ask the owner and record the answer._ | Hashes pinned in every catalog entry, trusted keys by policy, `require` for organizations. When the default moves to `require` is unanswered ([plugins page](../features/plugins-hooks.md))                                                                                                       | accepted  |
| R6 DNS rebinding between the address check and the connect remains only where something else resolves the name: a proxy, the OAuth sign-in page in the user's browser, plugin sources with `allowPrivatePluginSources` on ([ADR 0007](../../adr/0007-secure-by-default-plugins-hooks-network.md))              | Low        | Medium | _Unknown - ask the owner and record the answer._ | 1.137.0: the readiness probe, MCP, MCP OAuth, plugin downloads and git clones connect only to the addresses their guard judged, as `http.request` and the browsers already did ([pinning](../../SECURITY.md#how-a-connection-is-pinned)). Behind a proxy the proxy has to refuse inside addresses | accepted  |
| R7 Organization policy is unsigned and fails open when it cannot be fetched ([docs/SECURITY.md](../../SECURITY.md))                                                                                                                                                                                            | Low        | Medium | _Unknown - ask the owner and record the answer._ | Every field only narrows, so a forged policy cannot widen access. Fail-open is allowed for this one endpoint only                                                                                                                                                                                 | accepted  |
| R8 Approved generated code can be wrong, and workspace content sent to a hosted backend leaves the machine ([docs/SECURITY.md](../../SECURITY.md), "Residual risks")                                                                                                                                           | High       | Medium | _Unknown - ask the owner and record the answer._ | Diff review, the context receipt, zero data retention, Workspace Trust                                                                                                                                                                                                                            | accepted  |
| R9 Attachment screening is on the file name, not the bytes. A determined user can paste a secret ([docs/SECURITY.md](../../SECURITY.md))                                                                                                                                                                       | Low        | Low    | _Unknown - ask the owner and record the answer._ | Stops accidents in multi-select and folder drops. The extension host refuses credential-shaped names whatever the webview did                                                                                                                                                                     | accepted  |
| R10 Secret-shaped text returns to the repository (the 2026-11-28 incident, [record](../../incidents/2026-11-28-fake-openai-key-flagged.md))                                                                                                                                                                    | Low        | Medium | The owner                                        | Fakes built at run time, gitleaks in four places, push protection, `.gitignore` patterns, rule 14a. Hooks skip the scan if gitleaks is not installed, so CI is the real gate                                                                                                                      | mitigated |
| R11 A GitHub alert goes unseen. Alert 1 sat open from 2026-10-02 to 2026-11-28                                                                                                                                                                                                                                 | Medium     | Medium | _Unknown - ask the owner and record the answer._ | `npm run security:check` lists open alerts when `gh` is signed in; rule 14b says no alert stays open. Nothing in the repository says who watches notifications                                                                                                                                    | open      |
| R12 After the history rewrite, GitHub may keep cached views of old commits and `refs/pull/*` of closed pull requests until GitHub Support purges them. Every commit id changed ([project page](../project/README.md))                                                                                          | High       | Low    | The owner                                        | The values were fake. A purge request is blocked on the owner                                                                                                                                                                                                                                     | open      |
| R13 Generic (non-provider) secret patterns and validity checks could not be enabled on this GitHub plan ([incident](../../incidents/2026-11-28-fake-openai-key-flagged.md))                                                                                                                                    | Medium     | Low    | _Unknown - ask the owner and record the answer._ | gitleaks covers generic patterns in CI and in hooks                                                                                                                                                                                                                                               | accepted  |
| R14 Smart App Control on Windows can block native `.node` binaries and stop local test runs ([TESTING](../../TESTING.md), [threat model](../../THREAT_MODEL_RUNTIME_V2.md))                                                                                                                                    | Medium     | Low    | _Unknown - ask the owner and record the answer._ | CI is the gate. `npm run preflight` runs the same steps in a Linux container, so it is not affected. Runtime posture is not affected                                                                                                                                                              | accepted  |
| R15 One release path. Marketplace publishing needs the repository secret `VSCE_PAT` for publisher `clawai`; no CODEOWNERS file exists; the Marketplace cannot recall an installed version, so a fix is a new release ([PUBLISHING](../../PUBLISHING.md))                                                       | Medium     | High   | _Unknown - ask the owner and record the answer._ | Release verifies checksums and provenance and rejects a reused tag. How many people can release, who rotates the token and what branch protection exists are not recorded                                                                                                                         | open      |
| R16 Some gates run only after the push. `npm run ship` cannot run the Playwright and extension-host suites; twelve pushes went red between 1.79.0 and 1.84.0 ([CI failures](../../CI_FAILURES.md))                                                                                                             | Medium     | Low    | _Unknown - ask the owner and record the answer._ | The Linux ship gate ([ADR 0008](../../adr/0008-ship-gate-ci-parity.md)); each new failure class adds a row; the push is watched until CI and Release are green                                                                                                                                    | mitigated |
| R17 Nine parity rows are only partly delivered (F030, F093, F095, F097, F098, F099, F100, F101, F108; F067 and F081 shipped, F030 is built but switched off). Each waits on the backend, a product decision, the platform or a live proof ([PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md))           | High       | Medium | _Unknown - ask the owner and record the answer._ | Each remainder is written down with what must change. Blocked on the backend, a product decision, the platform or a live proof. Recount before quoting a number                                                                                                                                   | open      |
| R18 Documents contradict each other, so a reader can trust a stale statement ([Security](../security/README.md), [Drift](../drift/README.md))                                                                                                                                                                  | High       | Low    | _Unknown - ask the owner and record the answer._ | The drift log and the contradiction lists record them. None is fixed yet                                                                                                                                                                                                                          | open      |
| R19 Development-tool advisories recur. 23 were open at once until 1.116.0. A compromised build or test tool reaches the VSIX ([CHANGELOG 1.116.0](../../../CHANGELOG.md))                                                                                                                                      | High       | Medium | _Unknown - ask the owner and record the answer._ | `npm audit` on all dependencies pre-push and weekly, OSV-Scanner, Dependabot, `@vscode/vsce` pinned through `overrides`. Linters are upgraded in their own change                                                                                                                                 | mitigated |
| R20 Local hooks may not be installed. `npm ci --ignore-scripts` skips `prepare`, which enables `.githooks`. Derived from npm behaviour; the repository does not say so                                                                                                                                         | Medium     | Low    | _Unknown - ask the owner and record the answer._ | CI re-checks the version bump and scans for secrets, and `npm run ship` re-checks before the push                                                                                                                                                                                                 | open      |
| R21 Two residuals recorded in ADRs: mail in the cross-window mailbox can be forged by anything that can write the user's global storage, and a web page can make VS Code focus the ClawAI view ([ADR 0005](../../adr/0005-cross-window-mailbox.md), [ADR 0001](../../adr/0001-uri-handler-navigation-only.md)) | Low        | Low    | _Unknown - ask the owner and record the answer._ | Mail is a steering suggestion, never a command, and is redacted and validated. The handler opens a view only and never sends, runs or approves                                                                                                                                                    | accepted  |
| R22 Wolverine (future): the threat model is a draft, no independent security owner is named, and the invariants await the owner's confirmation. Nothing is built                                                                                                                                               | Not rated  | High   | _Unknown - ask the owner and record the answer._ | Security before the feature: threat model and ADR-229 first. Sources are in the ClawAI monorepo (`<monorepo>/docs/03-architecture/agent-incident-threat-model.md`, `<monorepo>/docs/13-adr/adr-229-wolverine-planes-and-incident-intake.md`)                                                      | planned   |
| R23 Wolverine (future) accepts these residuals: a valid installation can lie, redaction is pattern based, a Redis outage stops reports on purpose, models can be misled, and no claim is made that the sandbox cannot be escaped                                                                               | Not rated  | Medium | _Unknown - ask the owner and record the answer._ | Reports are untrusted data, budgets fail closed, the healer acts only through a broker and policy                                                                                                                                                                                                 | planned   |

## Count by status

- open: 10 (R1, R2, R3, R4, R11, R12, R15, R17, R18, R20)
- mitigated: 3 (R10, R16, R19)
- accepted: 8 (R5, R6, R7, R8, R9, R13, R14, R21)
- planned: 2 (R22, R23)

Recount when a row changes. The counts are derived from the table above, not from a tool.

## What would close each open row

Each line names what would settle the row. R1 to R3, R12 and R17 come from the cited sources; R4, R11, R15, R18 and R20 are this page's suggestion. None of it exists yet.

- R1: a Windows-native answer ([sandbox page](../features/sandbox-redaction-secrets.md), open questions).
- R2: a host-lane run or a manual run recorded in a delivery report ([TESTING](../../TESTING.md)).
- R3: a live lane against a current backend for the 2026-09-30 routes, or a 404 fallback in the client ([ROADMAP](../../ROADMAP.md)).
- R4: a backend-side test or a written statement from the backend owner. The extension cannot prove it.
- R11: a named person or routine who reads GitHub alerts, and `security:check` run before every ship ([secure-every-change](../../../skills/secure-every-change/SKILL.md)).
- R12: the GitHub Support purge, requested by the owner ([project page](../project/README.md)).
- R15: a recorded count of people who can release and the token's rotation owner ([branch and tag rules](../infra/README.md) are recorded).
- R17: the backend routes, product decisions or platform change each row names ([PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md)).
- R18: fixing the documents in [Security](../security/README.md) and [Drift](../drift/README.md), then recording the fix.
- R20: a documented step to enable the hooks after `npm ci --ignore-scripts`.

## Closed or retired

- 2026-11-28: the fake OpenAI-shaped value is removed from the tree and, by the owner's order, from the whole history. No real credential was exposed ([incident](../../incidents/2026-11-28-fake-openai-key-flagged.md)). The recurrence risk stays as R10.
- 1.116.0: the 23 open dependency advisories were fixed and `npm audit` reported none. It recurred on 2026-12-22 (8 advisories, fixed in 1.145.0). The recurrence risk stays as R19.
- Between 1.79.0 and 1.84.0: twelve red pushes led to the Linux ship gate. The residual stays as R16.
- A statement that the plugin signature code was uncommitted is stale: signatures shipped in 1.84.0 ([ADR 0006](../../adr/0006-plugin-publisher-signatures.md)). It is listed in [Security](../security/README.md) so the threat model gets fixed.

## When to change this page

A change that adds a boundary, a default, a dependency or a release step adds or updates a row in the same commit ([rule 18](../../RULES.md)). A risk nobody can name an owner for keeps the gap marker until the owner answers.

## Not rated or not owned

_Unknown - ask the owner and record the answer._ Which person or role owns each row marked with the gap marker, and do they confirm the ratings?

_Unknown - ask the owner and record the answer._ Which of these risks does the owner accept for the next release, and which block it?

## Where the evidence is

- Controls and incidents: [Security](../security/README.md), [docs/SECURITY.md](../../SECURITY.md), [threat model](../../THREAT_MODEL_RUNTIME_V2.md).
- What is not yet proven: "Not yet proven" in [ROADMAP](../../ROADMAP.md), and [TESTING](../../TESTING.md).
- What is left of partly delivered features: [PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md).
- Decisions that accepted a residual: [Decisions](../decisions/README.md).
- Feature-level gaps and open questions: each page in [Features](../features/README.md).

## Added 2026-11-28

- **Users on VS Code older than 1.106 stop receiving updates (accepted).** From 1.122.0 `engines.vscode` is `^1.106.0`
  (owner decision, 2026-11-28, so the chat can live in the Secondary Side Bar). Anyone on VS Code 1.98 to 1.105, or on a
  fork whose engine is older, stays on 1.121.0: fixes, security patches and new features no longer reach them, and the
  panel's security posture on those versions is whatever 1.121.0 shipped. Likelihood: certain for that group. Impact: Low to
  Medium, unknown size. Mitigation: the Marketplace keeps offering the last compatible release; the changelog says who is
  affected; update VS Code. How many installs are below 1.106: _Unknown - ask the owner and record the answer._ Owner:
  Ihab. Status: accepted. Sources: [CHANGELOG 1.122.0](../../../CHANGELOG.md),
  [stack](../stack/README.md), [feature page](../features/webview-views-commands.md).

- **Translations never reviewed by native speakers (unknown).** Likelihood: unknown. Impact: wrong or awkward text in
  12 languages. Mitigation: native review per language. Owner: Ihab.

## Added 2026-12-24

Same reading as above: this page's view of the cited source, not confirmed by the owner. IDs continue the table.

- **R24 The bulk-release features were tested in unit tests, not live (open).** The 49 registered features, the command line and SDK surfaces of read-only SSH, contract checks and sub-agent files, and the changes released in 1.147.0 and 1.148.0 have no live run against a real backend or server. Likelihood: Medium. Impact: Medium. Mitigation: unit and mock tests; the changelog names what was not run. Owner: _Unknown - ask the owner and record the answer._ Sources: [bulk release record](../../changes/2026-12-23-bulk-feature-release.md), [PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md).
- **R25 Desktop control is released and on by default (open).** Since 1.161.0 the user setting defaults to on; a closed gate still removes the tool. The image is published and pinned since 1.163.0; the server setting decides. The risk is allowing it without a live run on Windows and macOS hosts, Podman and arm64, none of which were tried. Mitigation: the 55 cases on every build, approval on every operation, the organization policy, the kill key ([ADR 0010](../../adr/0010-desktop-computer-use.md)). Owner: the release lead.
- **R26 The licence has not had a legal review (unknown).** Apache 2.0 with the Commons Clause and a visible notice. The change record lists "a legal review" as not verified ([record](../../changes/2026-12-22-licence-and-copyright-notice.md), [ADR 0013](../../adr/0013-source-available-licence-and-visible-copyright.md)). _Unknown - ask the owner and record the answer._
- **R27 Many surfaces have no test (open).** The generated inventory counts 118 rows with no test found ([SURFACE_INVENTORY](../../parity/SURFACE_INVENTORY.md)). Mitigation: the inventory check keeps the number visible. Owner: _Unknown - ask the owner and record the answer._
- **R28 A release can fail to publish after it is committed (mitigated).** 1.128.0, 1.146.0 and 1.147.0 were never published; 1.147.0 stopped because line endings changed the generated licence notices ([CI_FAILURES](../../CI_FAILURES.md), [memory](../../../memory/README.md)). Mitigation: the notices script normalizes line endings and a test covers it. Owner: the release lead.
- **R29 Search limits are fixed numbers (accepted).** A workspace search stops at 20 seconds and a runtime read at 60 seconds, as constants ([ADR 0020](../../adr/0020-a-workspace-search-answers-within-a-time-limit-with-what-it-found.md)). A slow disk may cut a large search short; the agent says so. _Unknown - ask the owner and record the answer._ Whether they should be settings.

Counts after this addition: open 12 (adds R24, R27), mitigated 5 (adds R25, R28), accepted 9 (adds R29), planned 2, unknown 1 (R26).

Review when: a risk is closed, a feature is proven live, or the owner confirms a likelihood.

Last verified 2026-12-24.

## Added 2026-12-30

- **R30 1.164.0 to 1.178.0 were not run in a real editor before this record (open).** Panel pages, the mode selector,
  reload of tabs, delete against the server and the new cards have unit and headless browser tests at most. Likelihood:
  Medium. Impact: Medium. Owner: _Unknown - ask the owner and record the answer._
- **R31 Bypass permissions removes the person from the loop (accepted).** After web text too. Mitigation: switched on
  by the person only, never under an organization limit, paid media, desktop actions and destructive, administrator and
  production actions still ask
  ([ADR 0025](../../adr/0025-bypass-permissions-is-a-user-only-mode-under-the-organization-ceiling.md)).
- **R32 Search and paid-media tools are on by default (accepted).** A query leaves the machine without a question in
  Auto; an older server that does not know `AUTO` research may refuse a chat turn. Mitigation: paid media asks; Off
  removes the web tool. The older-server case was not tried.
