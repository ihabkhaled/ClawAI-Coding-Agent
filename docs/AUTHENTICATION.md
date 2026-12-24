# Authentication

The editor extension delegates login and consent to the configured ClawAI web
app. It never asks for or receives the account password. (The command-line
client and the SDK are different: they can sign in with `CLAW_EMAIL` and
`CLAW_PASSWORD`; see [Headless sign-in](#headless-sign-in).)

What this page is: how the extension signs a person in, where the session is
kept and how it is renewed and ended. How to use it: open the ClawAI view and
press Connect. Choose the connection in the settings `clawAI.backendEnvironment`,
`clawAI.backendCustomUrl`, `clawAI.frontendEnvironment` and
`clawAI.frontendCustomUrl` (all machine scope, so a repository cannot set them;
the older `clawAI.backendUrl` is only read for migration).

Before authentication, the webview renders only its connection gateway. The
user independently selects Cloud (the default since 1.118.0), Local, or Custom
Backend and Frontend origins, then starts authorization from the in-extension Connect button. Local
resolves both origins to `https://claw.local`; Cloud resolves both to the
hosted deployment at `https://claw-ai.co`, which serves the API and the web app
under one publicly trusted certificate (`src/core/configuration.ts`). A custom
URL must be `http` or `https` with no embedded credentials, query or fragment;
`http` is accepted only for `localhost`, `127.0.0.1`, `[::1]` and `claw.local`. The two lanes are independent: a Cloud
backend with a Local frontend is a valid, if unusual, selection, and the
extension does not couple them. History, models, workspace context, and the
composer are not rendered as available controls until the session is
authenticated. Connection progress and failures remain inside the webview
instead of opening VS Code input or warning dialogs.

Tokens are keyed by a SHA-256 digest of the normalized backend origin
(`clawAI.session.v2.<digest>` in `SecretStorage`), so the Local and Cloud lanes
hold separate sessions. Switching between them does not carry a
session across, and it does not destroy the one left behind.

API calls, token exchange, models, chat, and agent runs use the Backend origin.
The browser authorization page uses the Frontend origin, so split deployments
do not incorrectly open a backend-hosted web route. Connect creates a PKCE
verifier (S256 challenge) and a one-shot HTTP callback at
`http://127.0.0.1:<port>/auth/callback`, the port chosen by the system. Before registering that callback,
the extension passes it through VS Code's `env.asExternalUri`. Local VS Code
returns the same route; Remote SSH, Dev Containers, WSL, tunnels, and desktop
Codespaces can map it through VS Code's managed port-forwarding path so the
browser reaches the extension host instead of its own unrelated localhost. The
backend authorization request contains the resolved callback, a cryptographic
state value, and the PKCE challenge. After the user approves the request in
ClawAI, the browser redirects the short-lived authorization code through that
route to the loopback listener. The extension validates the state, exchanges
the code with the verifier, and immediately closes the listener.

The listener binds only `127.0.0.1`, so it is not reachable from other hosts.
It answers `405` to anything but GET, `404` to any path but `/auth/callback`,
and `400` to a callback whose state does not match or that arrives after the
first one; it also times out. Whether the backend accepts a callback
registration that carries a query is a backend rule and is not checked in this
repository. The result page has a restrictive CSP (a fresh nonce) and contains
no token or authorization code; it removes the query from the address bar.
The complete browser attempt also has a two-minute deadline. Cancel or timeout
aborts its HTTP work, closes the callback listener, restores the Connect action,
and lets the next click create a new PKCE request and authorization link.

After runtime validation, access and refresh tokens are stored as one strict
token pair in VS Code `SecretStorage`, keyed by a digest of the normalized
backend origin. Tokens issued by one origin cannot be loaded, refreshed, or
cleared by another. They survive tabs, windows, reloads, and VS Code restarts.
Corrupt stored data is replaced by an empty record and treated as disconnected.
One session is shared by every window for an origin; changes are serialized by
a lock file in the operating system's temporary folder (`src/core/session-lock.ts`).
The old origin-agnostic credential (`clawAI.session`) is deliberately deleted
at start-up and at logout rather than guessed into an origin, so upgrading from
that legacy format requires one safe reconnect.

Connect authorizes a candidate backend before changing the saved endpoint.
Exchanged credentials remain staged in memory while the candidate profile is
validated and are committed only after the attempt still owns authorization.
Duplicate submissions share one browser attempt, and Cancel aborts every
network stage without showing an error. Only successful authorization plus
profile validation activates and persists the candidate endpoint. A direct
settings change clears the prior account first and may resume only a stored,
origin-scoped session whose profile validates on the selected backend.

A request on an access token within two minutes of its expiry rotates the
session first (`ACCESS_TOKEN_REFRESH_SKEW_MS`); a transient failure of that
early rotation is ignored and the request is still sent. For an authenticated
401, the client:

1. joins any refresh already in progress;
2. exchanges the refresh token at `/auth/refresh`;
3. validates and atomically replaces the stored token pair;
4. retries the original request exactly once.

If the backend rejects the refresh token, the stored session is cleared and no
further refresh is tried; the person signs in again.

Logout invalidates the credential epoch and clears local tokens and UI state
before the best-effort backend call, including when the backend is unavailable.
Late refreshes re-check ownership before and after storage writes. Logout also
invalidates account-bound data loads and clears retained-tab transcripts before
another account can connect. Tokens are never exposed in settings, URLs, logs,
telemetry, or diagnostics.

## Headless sign-in

The `clawai` command-line client and the SDK read `CLAW_TOKEN` (optionally with
`CLAW_REFRESH_TOKEN`), or `CLAW_EMAIL` and `CLAW_PASSWORD` (the older
`CLAW_LIVE_*` names still work); a token wins when both are set
(`authFromEnvironment`, `src/headless/headless-args.ts`). With a password the
client signs in once to approve the same authorization flow without a browser
(`src/headless/headless-sign-in.ts`), then ends that password session as soon
as the exchange finishes, also when it fails. Values are never printed. The
options and exit codes are in [HEADLESS.md](HEADLESS.md).

A rate-limited sign-in (`429`) honours `Retry-After`, otherwise waits with growing random delays, and stops after four
tries; `401` and `403` stop at once. Processes do not share a token: there is no secure store in the host-free runtime,
so none is written to disk ([HEADLESS.md](HEADLESS.md)).

## Where the code and tests are

- Flow: `src/services/browser-authorization-service.ts`,
  `src/core/loopback-authorization.ts`, `src/core/vscode-authorization.ts`.
- Storage and renewal: `src/core/session-vault.ts`, `src/core/session-lock.ts`,
  `src/backend/backend-client.ts`, `src/backend/session-refresher.ts`.
- Connection state: `src/services/agent-connection-service.ts`.
- Tests (`tests/unit/`): `browser-authorization-service`, `loopback-authorization`,
  `vscode-authorization`, `session-vault`, `session-vault.rotation`,
  `session-lock`, `session-refresher`, `agent-connection-service`,
  `agent-connection-service.session-boundaries`, `headless-sign-in`.

Review when: the callback, the token storage key, the refresh rules, the default
connection or the headless credentials change.

Last verified: 2026-12-24.
