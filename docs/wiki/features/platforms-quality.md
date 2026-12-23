# Platforms: observability, security and testing

> 36 ready-made connections (the "quality" group, 36 of the 231 catalogue rows) to monitoring, incident, security and testing tools. You pick one, see the address or command, and sign in.

## Services covered

- Observability and incidents (14, `src/core/platforms/catalog/quality-platforms-observability.ts`): Sentry, Datadog, Grafana Cloud,
  Grafana (self-managed), New Relic, Dynatrace, Honeycomb, Elastic Agent Builder, Axiom, Better Stack, Prometheus, PagerDuty,
  incident.io, Rootly.
- Security and sign-in providers (11, `src/core/platforms/catalog/quality-platforms-security.ts`): Snyk, Semgrep, SonarQube Cloud,
  SonarQube Server, GitGuardian, Socket, Checkmarx One, Endor Labs, Okta, Clerk, WorkOS.
- Testing (11, `src/core/platforms/catalog/quality-platforms-testing.ts`): Playwright, Chrome DevTools, BrowserStack, Sauce Labs,
  TestMu AI, Cypress Cloud, Qase, Grafana k6, Applitools Eyes, Checkly, CodeRabbit (category developer tools in the code).

## How to use

- **Connect a Platform** (`clawAI.connectPlatform`) opens the searchable list; **Show Connected Platforms** (`clawAI.listPlatforms`)
  and **Disconnect a Platform** (`clawAI.disconnectPlatform`) manage what is saved. The full flow is in
  [Connect a platform](connect-a-platform.md); jobs that use connected platforms are in [Platform workflows](platform-workflows.md).
- The six groups hold 231 rows together: work 32, documents 32, design 36, cloud 48, data 47, quality 36
  (`src/core/platforms/platform-catalog.ts` joins them). No test pins the exact numbers; the tests only check lower bounds
  and that every row is well formed.

## Why

- **Business:** teams already pay for these tools. Connecting one should take a minute, not a search through vendor docs.
- **Product:** before, you had to find the server address or package yourself. Now it is in the list, with who publishes it and how you sign in.
- **Technical:** each platform is one row of data in `src/core/platforms/catalog/quality-platforms-*.ts`. There is no code per vendor.

## How it works

- Hosted servers from the vendor are preferred. Local ones carry an exact version.
- Where a vendor has regions, you type the server address for your region and only that vendor's own addresses are accepted.
- Prometheus is the only community server here, because the project has no server of its own.

## How it fails

- A typed address that does not match the vendor's pattern is refused before anything is connected.
- Local servers need `npx`, `uvx` or Docker on your computer.
- PagerDuty needs an OAuth app you register there first.
- For Elastic, paste the key as `ApiKey`, a space, then the key.

## Security

- Every row was checked against the vendor's own page or repository on 2026-12-23. `docsUrl` names that page.
- A token is sent over plain `http` only to this computer (Grafana). SonarQube Server requires `https`.
- HashiCorp Vault is left out: its own README says it may show secret values to the model.
- Okta asks only for permission to read users and groups. Chrome DevTools starts with Google usage statistics off.

## Tests

- `tests/unit/quality-platforms.test.ts` (this group) and `tests/unit/platform-catalog-integrity.test.ts` (every group).

## Not verified

- No sign-in was completed and no tool was called on any platform.

## Sign-in details fixed on 2026-12-23

- Elastic sends `Authorization: ApiKey <key>`: the row now carries the `ApiKey ` prefix (Elastic's API-key page).
- PagerDuty has no automatic client registration: the user registers an OAuth app and gives its client ID and secret.

## Review when

- a row of `src/core/platforms/catalog/quality-platforms-*.ts` is added, removed or re-read, or the address rules for Grafana, SonarQube or Elastic change.

Last verified: 2026-12-24 against version 1.148.0.
