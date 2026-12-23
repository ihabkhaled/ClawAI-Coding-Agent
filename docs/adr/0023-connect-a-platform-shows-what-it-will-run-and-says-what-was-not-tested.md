# 0023. Connect a Platform shows exactly what it will save and says what was not tested

Status: accepted, 2026-12-23 (1.147.0).

Sign-in without a client id is [ADR 0015](0015-mcp-oauth-discovery-and-dynamic-registration.md).

## Why

- **Business:** a tool the user cannot connect in a minute does not get used; the hand-written MCP settings step is removed
  ([connect-a-platform](../wiki/features/connect-a-platform.md)).
- **Product:** the user sees the final address or full command line, the publisher (vendor or community), the sign-in kind and
  the documentation link before anything is saved.
- **Technical:** one pure function (`buildPlatformServer`) turns a catalogue row plus the user's checked inputs into one entry of
  the user setting `clawAI.mcpServers`; the existing MCP registry reads it, so nothing new can run by itself.

## Decisions

1. **More than 200 ready-made entries; every use still asks.** Addresses were checked against each vendor's pages, not by a full sign-in
   for every entry.
2. **The list says "Not tested yet" and "Needs your own app"** where that is true, so the claim never goes beyond the check.
3. **A platform is "Added" and "Not signed in yet" until it works;** "Connected" means it works.
4. **Product names belong to their owners;** the list says ClawAI is not affiliated with or endorsed by them.

## Consequences

- Tests: `tests/unit/platform-catalog-integrity.test.ts`. Not run: a live sign-in from the extension to any platform.
