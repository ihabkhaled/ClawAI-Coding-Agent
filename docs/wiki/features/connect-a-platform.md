# Connect a platform

> Pick GitHub, Jira, Figma, AWS and more from a list, see exactly what will be written, and connect it in one step.

## Why

- **Business:** a tool the user cannot connect in a minute does not get used. This removes the hand-written MCP settings step.
- **Product:** the user always sees the final address or full command line, the publisher (vendor or community), the sign-in kind and the documentation link before anything is saved.
- **Technical:** one pure function (`buildPlatformServer`) turns a catalogue row plus the user's checked inputs into one entry of the user setting `clawAI.mcpServers`. The existing MCP registry reads it, so nothing new can run by itself.

## Before and after

- Before: find the vendor page, copy an address or package name, write JSON into the settings, hope the sign-in works.
- After: three commands. "Connect a Platform" (`clawAI.connectPlatform`, searchable list, grouped by category), "Show Connected Platforms" (`clawAI.listPlatforms`: status, token, documentation, disconnect) and "Disconnect a Platform" (`clawAI.disconnectPlatform`). There is no setting of its own; the result is one entry of `clawAI.mcpServers`. `clawAI.connectPlatform` also takes a catalogue id, so a workflow can start the same flow; the confirmation is still always shown.

## How it works

- Code: `src/core/platforms/platform-server.ts` (`buildPlatformServer`), `src/services/platform-connection-service.ts`, `src/services/platform-connection-sign-in.ts`, `src/services/platform-connection-prompts.ts`, `src/services/features/platform-connections-feature.ts`. The catalogue rows are grouped in the platform pages ([platforms-cloud](platforms-cloud.md), [platforms-data](platforms-data.md), [platforms-design](platforms-design.md), [platforms-documents](platforms-documents.md), [platforms-quality](platforms-quality.md), [platforms-work](platforms-work.md)).
- Inputs (a site name, a project) are checked against the row's anchored pattern, URL-encoded, and may never change the host, the port or the shape of the path. Nothing builds a shell string: a program is a command plus an exact argument list.
- A fixed address on this computer (`http://127.0.0.1:<port>` or `http://localhost:<port>`, no input in the host or the port) is allowed for desktop apps.
- Sign-in kinds: browser sign-in (reuses the MCP OAuth flow; for a vendor that needs your own app the exact redirect address and the docs link are shown first, a client secret is asked for in a password box and never written to settings), a pasted token (bearer, basic with a user name, a named header with an optional prefix, or an environment variable; kept in SecretStorage only), or none.
- Disconnect deletes the setting entry and the saved sign-in (tokens and the registered client) of exactly that server.
- An entry is "ours" only when its address or command, its variables and its sign-in all match what the catalogue would write. Anything else is the user's own server.

## How it fails

- A server of the same name that the user wrote is never replaced: the user is told and offered the settings.
- The 32 server limit (`MAX_MCP_SERVERS` in `src/core/mcp/mcp.constants.ts`), an unreadable `clawAI.mcpServers` setting, and the organization MCP policy each stop the connection with a clear message and write nothing.
- Backing out of the token box leaves the settings as they were.
- A catalogue pattern that cannot be compiled refuses every value instead of crashing.

## Security

- Only USER settings change, only after the user picked the platform and saw the confirmation. Every MCP list and call still asks first.
- A program that runs on this computer is refused in an untrusted workspace.
- Tokens and client secrets never enter a settings file. Error text is redacted.
- Catalogue integrity test: unique ids, https addresses, anchored patterns, exact package versions, real dates, every `{id}` declared, no secret-shaped text.

## Tests

- Unit tests in `tests/unit/`: `platform-server.test.ts`, `platform-catalog-integrity.test.ts`, `platform-connection-service.test.ts`, `platform-connections-feature.test.ts`, `platform-paths.test.ts`, `platform-previous-urls.test.ts`.

## Not verified

- No platform was connected with a real account, and no sign-in was completed in a browser.
- Catalogue summaries and input labels are English text passed through `vscode.l10n.t`; they have no translation yet. Names stay as the vendor writes them.
- The three commands are in the manifest (`package.json`), so they are in the palette. Their listing in the [commands-reference](commands-reference.md) is the canonical one.

## Review when

- A connect command is added, renamed or removed, or `buildPlatformServer` changes what it may write.
- The `clawAI.mcpServers` shape or the 32-server limit changes.

Last verified: 2026-12-24 against version 1.148.0.

## Checking the catalogue against the internet

`node scripts/labs/check-platform-catalog.mjs report.json` asks every entry's public address one gentle question, with no sign-in and no credential. Web servers get an MCP `initialize` request; a good answer, a sign-in challenge or public sign-in metadata passes. npm and PyPI packages must have the pinned version. Sign-in addresses must answer (the token address gets an empty form post, because it refuses a plain GET by design). A timeout or a block is retried once and then reported as unconfirmed, never as dead. Addresses on this machine and Docker images are skipped. The decisions live in `scripts/labs/platform-probe.mjs`, tested by `tests/labs/platform-probe.test.mjs`.
