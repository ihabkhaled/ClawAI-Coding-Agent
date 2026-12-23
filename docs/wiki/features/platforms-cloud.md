# Cloud and database platforms

> Ready-made connection details for 48 cloud, hosting, infrastructure and database MCP servers (the "cloud" group, 48 of the 231 catalogue rows).

## Services covered

- Hosting and infrastructure (19, `src/core/platforms/catalog/cloud-platforms-hosting.ts`): AWS, AWS Knowledge, Azure, Google Cloud,
  Google Cloud Run, Google Developer Knowledge, Cloudflare, Cloudflare Docs, Cloudflare Browser Run, Netlify, Railway, Render,
  Fly.io, Heroku, DigitalOcean, Terraform, Pulumi, Kubernetes, Docker Docs.
- Managed databases (15, `src/core/platforms/catalog/cloud-platforms-managed-data.ts`): Supabase, Neon, PlanetScale, Upstash, Turso,
  Prisma Postgres, MotherDuck, ClickHouse Cloud, CockroachDB Cloud, Snowflake, Databricks SQL, BigQuery, Firebase, Convex, Appwrite.
- Databases the user reaches with an address or key (14, `src/core/platforms/catalog/cloud-platforms-databases.ts`): PostgreSQL,
  Tiger Data Docs, MySQL, MongoDB, Redis, ClickHouse (self-managed), SingleStore, Couchbase, Neo4j, OpenSearch, InfluxDB 3,
  Pinecone, Qdrant, Weaviate.

## How to use

- **Connect a Platform** (`clawAI.connectPlatform`) opens the searchable list; **Show Connected Platforms** (`clawAI.listPlatforms`)
  and **Disconnect a Platform** (`clawAI.disconnectPlatform`) manage what is saved. The full flow is in
  [Connect a platform](connect-a-platform.md); jobs that use connected platforms are in [Platform workflows](platform-workflows.md).
- The six groups hold 231 rows together: work 32, documents 32, design 36, cloud 48, data 47, quality 36
  (`src/core/platforms/platform-catalog.ts` joins them). No test pins the exact numbers; the tests only check lower bounds
  and that every row is well formed.

## Why

- **Business:** connecting AWS, Supabase or PostgreSQL should take a choice from a list, not a search for a setup guide.
- **Product:** the user sees the address or command, the publisher and the sign-in before anything is connected.
- **Technical:** each platform is one data row, so adding or correcting one needs no new code.

## Before and after

- Before: the user found the server address or package and wrote the MCP settings by hand.
- After: the catalogue holds those details, read from the vendor's own page or repository on 2026-12-23.

## How it works

- `src/core/platforms/catalog/cloud-platforms.ts` joins three files: hosting, managed databases, and databases the user reaches with an address or key.
- Local packages carry an exact version. `npx` rows need Node.js and `uvx` rows need uv.
- Read-only is the default where the server has a setting for it: AWS, Azure, Kubernetes, Supabase, Neon, BigQuery, PostgreSQL, MongoDB, Couchbase, Neo4j, OpenSearch, InfluxDB and Qdrant. MySQL and ClickHouse servers are read-only unless the user opts out.
- For Convex, the tools that run functions or touch environment variables are switched off.

## How it fails

- A server that needs a missing program (`uvx`, `kubectl`, `gcloud`) does not start.
- AWS, Azure, Google Cloud, BigQuery, Firebase and Convex use a sign-in that already exists on the computer. Without one, their calls fail.
- An old pinned version keeps working until its publisher removes it. The row must then be checked again.

## Security

- No row carries a secret. Tokens and passwords go to SecretStorage.
- An address the user types may use an unencrypted connection only to this computer. MySQL and Redis take a host name instead; Redis asks whether to encrypt, and MySQL has no such question yet.
- Read-only settings are a guard, not a permission system. A read-only account on the platform is the real limit.
- Servers without a read-only mode, such as Heroku, Netlify, Render and Redis, can change things. Every MCP call still asks first.

## Tests

- `tests/unit/cloud-platforms.test.ts` (this group) and `tests/unit/platform-catalog-integrity.test.ts` (every group).

## Not verified

- No server was used with a real account, and no local package was started.
- Hosted servers were contacted once without credentials to confirm the address and the sign-in kind.

## Review when

- a row of `src/core/platforms/catalog/cloud-platforms-*.ts` is added, removed or re-read, or a pinned package version or read-only switch changes.

Last verified: 2026-12-24 against version 1.148.0.
