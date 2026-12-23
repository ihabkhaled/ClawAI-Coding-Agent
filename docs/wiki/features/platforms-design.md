# Platforms: design, diagrams, media and website builders

**What.** 36 ready-made MCP connections (the "design" group, 36 of the 231 catalogue rows). They are data rows in
`src/core/platforms/catalog/design-platforms-tools.ts` (19), `src/core/platforms/catalog/design-platforms-diagrams.ts` (9)
and `src/core/platforms/catalog/design-platforms-media.ts` (8).

**Services covered.**

- Design and website tools (19): Figma (desktop app), Sketch (desktop app), Figma (remote), Google Stitch, Canva, Penpot, Framer,
  Webflow, Wix, Squarespace Domains, Zeplin, Balsamiq, Supernova, Magic Patterns, Mobbin, 21st.dev, shadcn/ui, Magic UI,
  Adobe Express Developer.
- Diagrams and whiteboards (9): draw.io, Excalidraw, Mermaid Chart, Lucid, Miro, Whimsical, Eraser, Structurizr, tldraw.
- Media (8): Cloudinary, ImageKit, ImageKit DevTools, Icons8, LottieFiles, Descript, Runway, Synthesia.

## How to use

- **Connect a Platform** (`clawAI.connectPlatform`) opens the searchable list; **Show Connected Platforms** (`clawAI.listPlatforms`)
  and **Disconnect a Platform** (`clawAI.disconnectPlatform`) manage what is saved. The full flow is in
  [Connect a platform](connect-a-platform.md); jobs that use connected platforms are in [Platform workflows](platform-workflows.md).
- The six groups hold 231 rows together: work 32, documents 32, design 36, cloud 48, data 47, quality 36
  (`src/core/platforms/platform-catalog.ts` joins them). No test pins the exact numbers; the tests only check lower bounds
  and that every row is well formed.

**Why.** Business: designers and developers can use the agent with tools they already have. Product: no address to look
up. Technical: a platform is a row that can be checked, not code.

**Before and after.** Before, a user had to find the address and write the MCP configuration by hand. After, the picker
can show the address or command, the publisher and the sign-in from a row read from the vendor's own page.

**How it fails.** Figma desktop and Sketch are fixed addresses on this computer (`http://127.0.0.1:3845/mcp` and `http://localhost:31126/mcp`, the default ports) with no sign-in: the app must be open and its MCP server switched on, or the connection is refused. The remote Figma row needs a client ID from Figma and stops without one; its summary says so, and the desktop row is listed first. A vendor
can move or retire a server: check the row again at its `docsUrl`. Local packages have an exact version and do not
update themselves.

**Security.** No row holds a secret. draw.io, Excalidraw, Structurizr and tldraw need no account, but the drawing goes to
their server, and the summary says so. LottieFiles gives the agent every right the user has. Runway and Synthesia spend
the user's credits.

## Tests

- `tests/unit/design-platforms.test.ts` (this group) and `tests/unit/platform-catalog-integrity.test.ts` (every group).

**Not verified.** Nobody signed in to any of these services. Every hosted address answered an unauthenticated request on
2026-12-23. The local packages were not started. Sign-in and tool calls are untested.

## Review when

- a row of `src/core/platforms/catalog/design-platforms-*.ts` is added, removed or re-read, or Figma or Sketch change their local ports.

Last verified: 2026-12-24 against version 1.148.0.
