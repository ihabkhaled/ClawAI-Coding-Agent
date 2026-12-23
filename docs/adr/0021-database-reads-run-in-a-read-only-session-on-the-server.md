# 0021. Database reads run in a read-only session on the server

Status: accepted, 2026-12-23 (1.148.0).

## Why

- **Business:** a statement the agent reads as a "read" must not be able to change a customer's data, even when the reading was wrong.
- **Product:** the user approves a read; a read that hides a write inside a function or uses a lookalike verb must still fail.
- **Technical:** the first word of a statement is only a guess; the server's own read-only mode is the guarantee
  (comment in `src/services/database-read-only-session.ts`).

## Decisions

1. **Every statement classified as a read runs inside a read-only session of the engine itself:** PostgreSQL and CockroachDB
   (`BEGIN READ ONLY`, with the session default also set), MySQL and MariaDB (`START TRANSACTION READ ONLY`), Oracle
   (`SET TRANSACTION READ ONLY`) and SQLite (`-readonly` and `-safe`, which also removes `writefile()` and shell dot-commands).
2. **An engine with no such mode gets no wrapper** and relies on the statement classifier alone. In the code that is MongoDB, Redis,
   SQL Server, Elasticsearch, OpenSearch and Neo4j (`readOnlySession` returns nothing for them). Whether that is a deliberate limit or a
   gap: _Unknown - ask the owner and record the answer._
3. **Statements classified as writes are not wrapped** and keep their own approval and backup rules.

## Consequences

- Database statements hidden behind a read word were also stopped in 1.147.0.
- Tests: `tests/unit/database-read-only-session.test.ts`, `tests/live-process/database-read-only.live.test.ts` (needs containers).
