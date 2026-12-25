# Use my ClawAI connections

> The agent can use the platforms you already connected on the ClawAI website (GitHub, Slack, Jira, GitLab, Figma, ClickUp, Bitbucket, Google and others) with one click. The ClawAI server runs the tool, so no platform token, client id or client secret is ever on your computer.

## Business why

- A user who connected a platform once on the website should not connect it again inside the editor. Every platform app, its secret and its sign-in already live on the server ([connect a platform](connect-a-platform.md) is the path for platforms that are not connected there).
- Moving the secret off the user's machine removes a whole class of leaks (a token in a settings file, a log or a screenshot).
- What this is worth in revenue or retention: _Unknown - ask the owner and record the answer._

## Product why

- User problem: "I connected GitHub on claw-ai.co. Why does the editor ask me again?"
- Who: signed-in users whose plan includes plugins.
- How it shows up:
  - Setting `clawAI.connections.useClawAiAccount` (user settings only, off by default) and the command **ClawAI: Use My ClawAI Connections** (`clawAI.connections.use`), which asks once and switches it on.
  - Each connected platform appears as one MCP server named `clawai-<platform>` in `runtime.mcp servers`. The agent lists its tools with `runtime.mcp tools` and calls them with `runtime.mcp call`, exactly like any MCP server.
  - A platform that is not connected is listed too; calling it answers "not connected" and names the command **ClawAI: Open My Connections** (`clawAI.connections.open`), which opens the website page where it is connected.
  - The server's consent question (allow once, allow in this chat, always allow, deny) is shown on the existing approval card, and the answer is sent to the server.
- Acceptance criteria:
  - Nothing is offered until the user switches the setting on; an older server without the route hides the feature.
  - Every call still asks first in the editor (policy class R3) and the server may ask again.
  - The result is untrusted text, redacted and bounded like any MCP result.
  - A repository file cannot reach the connections: only a server made by this feature, with the plugin origin, gets a session.

## How it works

Key files:

- `src/backend/clawai-connections-client*.ts`: the three server routes and their schemas. `GET /plugins/agent-tools` lists the user's tools; `POST /plugins/invoke` runs one; `POST /plugins/consent-requests/:id/decision` sends the answer.
- `src/services/clawai-connections.ts`: the list (cached 30 s), the servers it adds to the registry (`pluginConfig`, `mergedPluginConfig`) and the connect wrapper (`wrapConnect`).
- `src/services/clawai-connections-servers.ts`: one `plugin` origin HTTP server per platform, no header, no credential, no OAuth block. Its address is the ClawAI server's own invoke route.
- `src/services/clawai-connections-session.ts`: the MCP session. A call becomes one invoke request; a consent answer becomes a decision and one repeat with the same call id.
- `src/services/clawai-connections-consent.ts`, `clawai-connections-tools.ts`: the question on the approval card, and the tool text for the model (the server's risk is written first).
- `src/services/clawai-connections-vscode.ts`: the words (`vscode.l10n.t`), the two commands and the wiring from the backend client. It has no unit test of its own: the editor API is only touched here.

Flow of one call:

1. The model calls `runtime.mcp call` for `clawai-github`. The approval card asks (R3), as for every MCP call.
2. The session sends `POST /plugins/invoke` with the platform's install id (or own-server id), the tool, its arguments, a fresh call id, surface `vscode` and `tainted: true`.
3. The server checks the plan, the owner, the arguments and the consent. If it needs a yes it answers `CONSENT_REQUIRED` with a request id and the redacted arguments.
4. The session puts the question on the approval card with at most four choices. "Allow in this chat" appears only when the chat is known; "Always allow" is left out for a tool whose "always" needs a second confirmation.
5. The answer goes to the decision route. A "no", a dismissed card, a stopped run or a failed send runs nothing. A "yes" repeats the call once with the same call id and the request id.
6. The server's answer comes back as untrusted text (redacted, cut at 48,000 characters). A refusal is shown by its code, never by the server's own message.

## Connected apps chosen by the server (chat questions)

A plain chat question on the newer engine can also use connected apps without this setting: the server picks them, as
on the website, and a change asks on the same card with the same words (no "Allow in this chat"). See
[Runtime V2 runs](runtime-v2-runs.md).

## Decisions

- **Server-side execution, not token release.** An earlier design handed the access token to the extension. It was dropped: plugin-service already holds connections, sign-in, consent and the invoke path, so the token never has to leave the server. Rejected: a token endpoint, stored consent columns and a new setting in workspace-service.
- **`tainted: true` on every call.** The extension cannot tell whether repository or web text is already in the agent's context, so every write asks again, even after "always". Rejected: guessing `false`.
- **Off by default, from user settings only.** A new way to reach private data must be switched on by the user in their own settings; a cloned repository's settings are never read for it.
- **Risk is shown, never lowered.** The server's level (read, write, delete) is written at the start of each tool's description and in the question. The editor already asks before every call, so nothing is ever less strict.
- **Not connected is listed, not hidden.** The user learns why a tool does not work and where to fix it.

## What was NOT verified

- No live sign-in, no real platform and no real consent card were used. The server module and the client are covered by unit tests with fake data only.
- Whether each vendor's hosted MCP server accepts a token from ClawAI's own OAuth app is not part of this feature any more: the server runs the platform's API itself. The list of platforms the server offers comes from the catalogue the server administrator curates.
- The unit tests `clawai-connections.test.ts`, `clawai-connections-client.test.ts` and `platform-connections-feature.test.ts` passed on 2026-12-24. The full service suite was not run.

## History

- 2026-12-23: added.

## Review when

- A route of the plugin service for tools, invoke or consent changes.
- The setting is turned on by default.

Last verified: 2026-12-24 against version 1.148.0.
