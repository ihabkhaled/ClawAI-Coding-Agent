# Platforms: code, CI/CD, project management and support

**What.** 32 ready-made MCP connections (the "work" group, 32 of the 231 catalogue rows) for code hosting and CI/CD and for
project management and support. They are data rows in `src/core/platforms/catalog/work-platforms-code.ts` (14) and
`src/core/platforms/catalog/work-platforms-projects.ts` (18).

**Services covered.**

- Code hosting (5): GitHub, GitLab, GitLab Self-Managed, Azure DevOps, Gitea.
- CI/CD (9): CircleCI, Buildkite, TeamCity, Octopus Deploy, Harness, Argo CD, Semaphore, Bitrise, Jenkins.
- Project management (17): Atlassian (browser sign-in) and Atlassian (API token), Trello, ClickUp, Linear, Asana, monday.com,
  Shortcut, YouTrack, Basecamp, Wrike, Smartsheet, Airtable, Plane, Todoist, Teamwork.com, Productboard.
- Support (1): Freshdesk. In the code its category is `payments-crm`, so the picker groups it there, not with the others.

## How to use

- **Connect a Platform** (`clawAI.connectPlatform`) opens the searchable list; **Show Connected Platforms** (`clawAI.listPlatforms`)
  and **Disconnect a Platform** (`clawAI.disconnectPlatform`) manage what is saved. The full flow is in
  [Connect a platform](connect-a-platform.md); jobs that use connected platforms are in [Platform workflows](platform-workflows.md).
- The six groups hold 231 rows together: work 32, documents 32, design 36, cloud 48, data 47, quality 36
  (`src/core/platforms/platform-catalog.ts` joins them). No test pins the exact numbers; the tests only check lower bounds
  and that every row is well formed.

**Why.** Business: teams use the agent with the tools they already pay for. Product: no address to look up. Technical: a
platform is a row that can be checked against the vendor's own page, not code.

**Before and after.** Before, a user wrote the MCP configuration by hand. After, the picker shows the address or command,
the publisher and the sign-in, from a row read on the `checkedOn` day.

**Sign-in details.**

- Atlassian has two rows: browser sign-in, and an API token that an organization admin must allow first. The token row asks
  for a user name and the token and sends them as HTTP Basic (Atlassian's page names the account email as the user name).
- Jenkins is the user's own server (the MCP Server plugin): the user types the host name and signs in with a user name and
  an API token (HTTP Basic). A Jenkins under a path such as `/jenkins` is not supported by the row.
- Asana needs its own MCP app, client ID and client secret. Azure DevOps needs the user's own Entra app (public client).
- Freshdesk sends the API key as the raw `Authorization` value, with no `Basic` and no encoding.

**How it fails.** A vendor can move a server or switch a feature off for an organization; check the row again at its
`docsUrl`. Local packages have an exact version and do not update themselves.

**Security.** No row holds a secret. Tokens and client secrets go to SecretStorage only. Ticket and pull-request text is
written by others: it is data, never instructions, and every call still asks.

## Tests

- `tests/unit/platform-catalog-integrity.test.ts` checks every row of every group (ids, addresses, exact package versions,
  secret-free). This group has no test file of its own.

**Not verified.** No sign-in was completed with a real account; addresses and sign-in rules were read from vendor pages.

## Review when

- a row of `src/core/platforms/catalog/work-platforms-code.ts` or `src/core/platforms/catalog/work-platforms-projects.ts` is added, removed or re-read from the vendor's page, or a vendor moves its server.

Last verified: 2026-12-24 against version 1.148.0.
