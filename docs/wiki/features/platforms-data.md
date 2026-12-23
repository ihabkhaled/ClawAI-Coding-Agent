# Platforms: data, payments, AI and developer tools

**What.** 47 ready-made MCP connections for analytics (PostHog, Looker, dbt), payments and CRM (Stripe, HubSpot, Square, Attio),
AI and web data (Hugging Face, LangSmith, Exa) and developer tools (Context7, Postman, Sourcegraph). They are data
rows in `src/core/platforms/catalog/data-platforms*.ts`.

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

**Not verified.** Nobody signed in to any of these services. Addresses were read from vendor pages on 2026-12-23 and most
hosted ones answered an unauthenticated request. Sign-in, tool lists and calls are untested.
