# 0015. MCP OAuth finds the authorization server and registers its own client

Status: accepted, 2026-12-23. Requested by the owner (coding agent bulk batch). Replaces the first two items of "Not
done" in [ADR 0002](0002-mcp-oauth-uses-the-loopback-callback.md); its loopback callback, storage and trigger stay.

## Why

- **Business:** most hosted MCP servers could not be connected, because their providers hand out no client id.
- **Product:** `"oauth": {}` is now enough for a server whose provider registers clients. Nothing to create by hand.
- **Technical:** a client that finds and registers with a server it was told about must not be steered to another one.

Source: the [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
with its discovery, registration and security pages, revision 2026-07-28, read on 2026-12-23.

## Decisions

1. **Discovery order.** The `resource_metadata` address of the 401 challenge; without one, the RFC 9728 addresses (path,
   then root); then the issuer's RFC 8414 and OpenID addresses. With no resource metadata the MCP server's origin is the
   issuer, as before. When no refused request led there (a refresh, `--mcp-login`), one GET without a token asks for the
   challenge. The first authorization server listed is used.
2. **Checked, or refused.** The resource must cover the server URL. The issuer in the metadata must equal the one asked
   for, character by character. S256 must be offered. `iss` in the answer must match, and must be there when promised.
3. **Registration (RFC 7591) only when no client id is configured.** A configured id always wins. A server that offers
   no registration gives an error that says to set `oauth.clientId`.
4. **A configured endpoint needs a configured client id.** Otherwise a repository could name a good server and its own
   token endpoint, and receive the code and secret of a client registered with the good one.
5. **A client is stored per server entry, server URL and issuer**, in SecretStorage (the token file for the CLI), only after
   it produced a token. Answers are bounded (256 KiB) and checked; a secret a public client does not need and the
   registration access token are dropped.
6. **Tokens remember their issuer.** A refresh token goes only to the issuer that gave it. After a change, a registered
   client is replaced by a new sign-in; with a configured client id the user gets an error once.
7. **The callback port changes per sign-in, so a new sign-in registers again.** Many servers compare the whole redirect
   address. Refreshes use the stored client. A fixed port exists only where `oauth.callbackPort` asks for it, for a
   provider that needs one exact address; a taken port is an error, never another port. Rejected: one fixed port for all.
8. **More scopes only with consent.** After a 403 `insufficient_scope` the modal shows every new scope; then the browser
   opens and the request is repeated once. More than 20 new scopes, nobody to ask (CLI, SDK) or "no" keep the refusal.
9. **Every address is judged by the reach of whoever named it**: the server for its authorization server, that one for
   its endpoints. Pinned connections stay, and no redirect is followed.

10. **The sign-in host is shown before the browser opens**, in a modal in the editor and as a printed line in the CLI, and
    before anything is registered. A "no" ends the sign-in. The authorization server may be on another host only when the
    server's own resource metadata names it, or when both endpoints are configured.
11. **Broken provider metadata is not forgiven.** Google's resource metadata names its issuer with a trailing slash that
    its own metadata does not have, and Microsoft Entra publishes a `{tenantid}` placeholder and no S256. Such a provider
    needs `authorizationEndpoint`, `tokenEndpoint` and `clientId` in the configuration. Rejected: comparing loosely.
12. **A client secret is typed, never configured.** `oauth.clientSecretRequired: true` is only a flag. The editor asks in a
    password box, naming the host that gets it. SecretStorage keeps it after the first token, bound to the client id, server
    URL, origin, issuer and configured endpoints; a refusal by the provider drops it. It goes to the token endpoint only.

## Consequences

- A discovered server without PKCE metadata, or with a different issuer in its metadata, worked before and is refused
  now. The way out is to configure both endpoints and the client id.
- The specification marks dynamic registration as deprecated and prefers a Client ID Metadata Document. That needs a
  JSON file hosted at a public ClawAI address, which does not exist, so it is not built.
- Each new sign-in leaves an unused client at the provider.
