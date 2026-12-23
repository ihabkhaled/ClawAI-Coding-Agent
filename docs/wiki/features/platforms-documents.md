# Platforms: documents, mail, calendar and communication

> Pick Gmail, Google Drive, Notion, Slack and others from a list instead of typing a server address. This is the "documents"
> group: 32 of the 231 catalogue rows.

## Services covered

- Google and Microsoft (10, `src/core/platforms/catalog/documents-platforms-office.ts`): Gmail, Google Drive, Google Docs, Google Sheets,
  Google Slides, Google Calendar, Google Chat, Google Tasks, Google Contacts, Microsoft 365 (Work IQ).
- Knowledge and documents (11, `src/core/platforms/catalog/documents-platforms-knowledge.ts`): Notion, Superhuman Docs (Coda), Dropbox,
  Craft, Evernote, Obsidian, Guru, GitBook, Mintlify, ReadMe, PandaDoc.
- Communication (11, `src/core/platforms/catalog/documents-platforms-communication.ts`): Slack, Discord developer docs, Twilio docs, Resend,
  Fastmail, Mailchimp, Calendly, Fireflies, Granola, Otter, Read AI.

## How to use

- **Connect a Platform** (`clawAI.connectPlatform`) opens the searchable list; **Show Connected Platforms** (`clawAI.listPlatforms`)
  and **Disconnect a Platform** (`clawAI.disconnectPlatform`) manage what is saved. The full flow is in
  [Connect a platform](connect-a-platform.md); jobs that use connected platforms are in [Platform workflows](platform-workflows.md).
- The six groups hold 231 rows together: work 32, documents 32, design 36, cloud 48, data 47, quality 36
  (`src/core/platforms/platform-catalog.ts` joins them). No test pins the exact numbers; the tests only check lower bounds
  and that every row is well formed.

## Why

- Business: people expect an agent to reach the documents and mail their work lives in.
- Product: before, a user had to find the MCP address and type it. After, the catalogue holds it with its source page.
- Technical: rows are data in `src/core/platforms/catalog/documents-platforms*.ts`. Each address was read on the
  vendor's own page on the `checkedOn` day.

## Google: what the user must do

Google runs one server per product. It has no automatic client registration, so each user brings their own registered
app (an OAuth client of their own Google Cloud project). ClawAI cannot supply one.

1. Open Google's [quick setup for personal use](https://developers.google.com/workspace/guides/configure-mcp-servers#quick-setup)
   and choose the **Desktop app** link. A company may block creating a Cloud project; then an administrator must help.
2. Pick or create a project, keep **Use this client for an AI-powered agent** selected, accept the policy, continue.
   Google enables the APIs and creates a client that works for that one Google account.
3. Copy the client ID and the client secret into the ClawAI connect step (Google's pages treat the secret as part of
   setup, so the rows ask for it). The secret is kept in SecretStorage only. Then sign in in the browser.

The Google rows carry Google's own sign-in addresses (`accounts.google.com` and `oauth2.googleapis.com`), because Google's
discovery data does not match the rule that the issuer must equal the server's own authorization server.

- One client ID serves all the Google rows, but each row signs in separately.
- The addresses end in `/mcp/v1self`, Google's endpoint for clients that cannot show its approval form. It has fewer tools:
  for example Google Chat can be read, not written to. Contacts uses `/mcp/v1`, the only one it has.
- Gmail asks for reading and drafting only. Label, trash and spam tools are listed but Google refuses them.

## Microsoft 365: what the user must do

- One server, Work IQ, covers mail, calendar, Teams, SharePoint and OneDrive. It is for work accounts and is billed by use.
- A Global Administrator enables Work IQ once. The user brings their own Entra app registration (a public client, so no
  secret) and administrator consent is also needed. The row carries the Entra work-account sign-in addresses
  (`login.microsoftonline.com/organizations`), read from Microsoft's identity page.
- The older per-app servers (Mail, Teams, Word and others) are left out: Microsoft says not to use them for new projects.

## Other rows that need the user's own app

- Slack: create an app, turn on its MCP server feature, add the loopback redirect, copy the client ID and secret (Slack
  has no dynamic registration).
- Dropbox: create a scoped app in the App Console, choose permissions, add the redirect, copy the app key. The secret is
  optional here. Dropbox registers a few named clients by itself, not ClawAI.

## How it fails

- No client ID: nothing is saved. A missing permission or a disabled API: the platform answers 401 or 403.
- Google lists its tools before sign-in, so a listed server is not proof of a working sign-in.

## Security

- Mail and shared documents are written by strangers. Their text is data, never instructions; every call still asks.
- Obsidian is the one community package. Its version is pinned and its key goes to an environment variable.

## Tests

- `tests/unit/documents-platforms.test.ts` (this group, including that exactly nine Google rows exist) and
  `tests/unit/platform-catalog-integrity.test.ts` (every group).

## Not verified

- No sign-in was completed with a real account. Addresses, sign-in metadata and vendor pages were read, nothing more.
- Google and Microsoft sign-in now have their sign-in addresses and secret handling in the rows, but no real Google or Entra
  sign-in was run; Entra may refuse the `resource` parameter.

## Review when

- a row of `src/core/platforms/catalog/documents-platforms-*.ts` is added, removed or re-read, or Google or Microsoft change their sign-in addresses (`src/core/platforms/catalog/oauth-endpoints.constants.ts`).

Last verified: 2026-12-24 against version 1.148.0.
