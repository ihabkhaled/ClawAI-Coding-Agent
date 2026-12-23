# MCP servers that sign in with a token

> The configuration says where a token goes. You type the token once, in a password box, and it goes only to that exact server.

## Why

- Business: many platforms offer only a personal access token, not OAuth. Without this they cannot be connected.
- Product: before, a user had to put the token in a file or could not connect at all.
- Technical: a token in `.clawai/mcp.json` is a token in a repository, so the configuration still refuses one.

## Before and after

- Before: MCP servers signed in with OAuth or not at all. `Authorization` in `headers` was, and still is, refused.
- After: a server may carry a `credential` description:

```json
{
  "servers": {
    "hosted": {
      "url": "https://mcp.example.com/mcp",
      "credential": { "placement": { "in": "bearer" } }
    },
    "local": {
      "command": "npx",
      "args": ["-y", "example-mcp@1.2.3"],
      "credential": { "placement": { "in": "env", "name": "EXAMPLE_TOKEN" } }
    }
  }
}
```

`placement` is `bearer`, `basic` with a `username`, `header` with a name and an optional `prefix` such as `ApiKey `
(HTTP), or `env` with a name (local servers). `Authorization` is allowed as the named header. The user name and the
prefix are part of what a saved token is tied to.

- Editor: "ClawAI: Save MCP Server Token" shows the address or the whole command, then asks for the token. "ClawAI: Remove
  MCP Server Token" deletes it.
- CLI: the token is read from an environment variable. `clawai --mcp-login <server> --mcp-config <file>` prints its name,
  `CLAWAI_MCP_TOKEN_<SERVER>_<DIGEST>`. There is no flag that takes the value.
- SDK: pass `mcp.credentials`. Without it such a server is refused.

## Security

- Kept in SecretStorage only, under the server name and a SHA-256 of its origin, its token placement and its address or whole command (program,
  arguments, variables, folder). A change to any of them finds no token, so nothing is sent.
- A server declared by a repository gets a token only after the user entered it for that server in that workspace, and
  never in an untrusted workspace.
- `https` only; `http` only on this computer. Redirects are refused, as for every MCP request.
- A local server gets it in its own environment, never in its arguments. A server from user settings starts in the home
  folder unless `cwd` says otherwise, so an open repository cannot supply the program a package runner finds first.
- Whatever the server sends back (results, tool lists, errors, its error output) has the token replaced by `[REDACTED]`,
  also when written as JSON, URL-encoded or base64. For `basic` the encoded user name and token pair is hidden too.
- Approval cards show the header or variable name, not the token.
- Header names that route or frame a request, and variables that choose which program or library runs, are refused.

## How it fails

- No token saved: the server is not contacted, and the message names the command to run.
- HTTP 401: one request, then "refused the saved token ... Replace the token". No retry.
- A token replaced or removed: connections that used the old one are closed.

## Limits

- After you change a server's address, the old token stays in SecretStorage, unused, until you restore the old
  configuration and remove it.
- A server that changes the token in another way before echoing it (for example reversed) is not caught.
- An edit to a local program itself, with the same command, is not noticed.
- A local server started by absolute `cwd` inside a repository runs what that repository contains.
- Plugins cannot declare a token.
- A 401 inside a local server is only what that server reports.

## Not verified

Written 2026-12-23. No test, type check or build was run by the author, and no real platform was contacted.

Tests: `mcp-credential`, `mcp-credential-connection`, `mcp-credential-service`, `mcp-credential-commands`,
`mcp-credential-variable`.
