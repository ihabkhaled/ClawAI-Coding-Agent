# Platforms: code, CI/CD, project management and support

**What.** 32 ready-made MCP connections for code hosting and CI/CD (GitHub, GitLab, Azure DevOps, Jenkins, Bitrise) and
project management and support (Atlassian, Linear, Asana, monday.com, Freshdesk). They are data rows in
`src/core/platforms/catalog/work-platforms*.ts`.

**Why.** Business: teams use the agent with the tools they already pay for. Product: no address to look up. Technical: a
platform is a row that can be checked against the vendor's own page, not code.

**Before and after.** Before, a user wrote the MCP configuration by hand. After, the picker shows the address or command,
the publisher and the sign-in, from a row read on the `checkedOn` day.

**Sign-in details.**

- Atlassian has two rows: browser sign-in, and an API token (user name is the account email) that an organization admin
  must allow first.
- Jenkins is the user's own server (the MCP Server plugin): the user types the host name and signs in with a user name and
  an API token (HTTP Basic). A Jenkins under a path such as `/jenkins` is not supported by the row.
- Asana needs its own MCP app, client ID and client secret. Azure DevOps needs the user's own Entra app (public client).
- Freshdesk sends the API key as the raw `Authorization` value, with no `Basic` and no encoding.

**How it fails.** A vendor can move a server or switch a feature off for an organization; check the row again at its
`docsUrl`. Local packages have an exact version and do not update themselves.

**Security.** No row holds a secret. Tokens and client secrets go to SecretStorage only. Ticket and pull-request text is
written by others: it is data, never instructions, and every call still asks.

**Not verified.** No sign-in was completed with a real account; addresses and sign-in rules were read from vendor pages.
