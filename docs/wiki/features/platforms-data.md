# Platforms: data, payments, AI and developer tools

**What.** 47 ready-made MCP connections (the "data" group, 47 of the 231 catalogue rows). They are data rows in four files
under `src/core/platforms/catalog/`: `data-platforms-ai.ts` (8), `data-platforms-analytics.ts` (11),
`data-platforms-business.ts` (11) and `data-platforms-developer.ts` (17).

**Services covered.**

- AI and web data (8): Hugging Face, Weights & Biases, LangSmith, Langfuse, Exa, Tavily, Firecrawl, Apify.
- Analytics (11): PostHog, Amplitude, Mixpanel, Google Analytics, Looker, Tableau, Power BI (Fabric IQ), dbt, Airbyte, Fivetran, Metabase.
- Payments and CRM (8): Stripe, HubSpot, Square, Paddle (live), Paddle (sandbox), RevenueCat, Attio, Close.
- Automation (3, in the business file, category developer tools): Zapier, Make, n8n.
- Developer tools (17): Context7, DeepWiki, Microsoft Learn, OpenAI Docs, Astro Docs, Shopify Dev, Algolia, Postman, Swagger,
  Kong Konnect, Sourcegraph, LaunchDarkly, Statsig, Contentful, Sanity, Strapi, WordPress.com.

## How to use

- **Connect a Platform** (`clawAI.connectPlatform`) opens the searchable list; **Show Connected Platforms** (`clawAI.listPlatforms`)
  and **Disconnect a Platform** (`clawAI.disconnectPlatform`) manage what is saved. The full flow is in
  [Connect a platform](connect-a-platform.md); jobs that use connected platforms are in [Platform workflows](platform-workflows.md).
- The six groups hold 231 rows together: work 32, documents 32, design 36, cloud 48, data 47, quality 36
  (`src/core/platforms/platform-catalog.ts` joins them). No test pins the exact numbers; the tests only check lower bounds
  and that every row is well formed.

**Why.** Business: people can use the agent with the tools they already pay for. Product: no address or package name to
look up. Technical: a platform is a row that can be checked, not code.

**Before and after.** Before, a user had to find the address and write the MCP configuration by hand. After, the picker
can show the address or command, the publisher and the sign-in from a row read from the vendor's own page.

**How it fails.** HubSpot needs the client ID of the user's own custom MCP connector (HubSpot's page lists a client secret as
well, so the row accepts an optional one and sends PKCE). A vendor can move or retire a server, so each row has `docsUrl` and `checkedOn`; check it again there.
Local packages have an exact version and do not update themselves.

**Security.** No row holds a secret. Payment rows say that writes can move money. Region inputs accept only the vendor's
own region names, and host inputs refuse a scheme, port, path, user name, IP address or `localhost`. A host the user
types receives that user's sign-in, so the picker must show the final address first.

## Tests

- `tests/unit/data-platforms.test.ts` (this group) and `tests/unit/platform-catalog-integrity.test.ts` (every group).

**Not verified.** Nobody signed in to any of these services. Addresses were read from vendor pages on 2026-12-23 and most
hosted ones answered an unauthenticated request. Sign-in, tool lists and calls are untested.

## Review when

- a row of `src/core/platforms/catalog/data-platforms-*.ts` is added, removed or re-read, or the host rule in `src/core/platforms/catalog/data-platforms.constants.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
