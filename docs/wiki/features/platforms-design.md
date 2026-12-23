# Platforms: design, diagrams, media and website builders

**What.** 36 ready-made MCP connections: design and website tools (Figma desktop and remote, Sketch, Canva, Google Stitch, Penpot, Framer, Webflow, Wix),
diagrams and whiteboards (draw.io, Excalidraw, Mermaid Chart, Lucid, Miro, Whimsical, Eraser) and media (Cloudinary,
LottieFiles, Descript, Runway). They are data rows in `src/core/platforms/catalog/design-platforms*.ts`.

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

**Not verified.** Nobody signed in to any of these services. Every hosted address answered an unauthenticated request on
2026-12-23. The local packages were not started. Sign-in and tool calls are untested.
