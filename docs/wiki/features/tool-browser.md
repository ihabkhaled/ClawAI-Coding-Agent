# browser.page tool

> The agent opens your web app in a hidden browser, reads it, clicks, types, takes screenshots and reads console and network errors, to check what it just built.

## Business why

- A coding agent that cannot see the page it built cannot say it works. [CHANGELOG](../../../CHANGELOG.md) 1.96.0: the browser lets the agent "check the app it just built".
- Browsers reach the network, so the tool must be safe by default. 1.99.0: "everything that can reach a website, run a script or start another agent is now asked about in every approval mode."
- _Unknown - ask the owner and record the answer._ (No document states the commercial reason for browser testing or who asked.)

## Product why

- Problem: UI bugs (overflow, console errors, failing requests) are invisible to a text-only agent.
- Users: developers building web apps with ClawAI, CI users of the CLI.
- How it shows up:
  - CLI/SDK tool `browser.page` with `--allow-tools browser` or `--browser-allow-host <host>`. Needs `playwright-core` and a Chromium (or `CLAW_BROWSER_PATH`).
  - Panel: browser tool with click, type, scroll, observe and screenshot (1.81.0); screenshots go to vision-capable models (1.83.0); **Attach Agent Browser Page** (composer globe button) adds a redacted `<browser>` block with origin and path only, title, selected text (8 KB) and visible text (16 KB), plus an optional screenshot (F036, 1.82.0).
  - `clawAI.browserOrigins` (default empty, resource scope) lets a workspace name sites, such as a dev server, the browser may open (1.29.0). Since 1.129.0 only the user-level entries (plus the backend, the frontend and approved local addresses) let a page reach private addresses; a workspace local entry asks once; an untrusted workspace's value is ignored.
- Acceptance criteria: private and local addresses stay blocked "unless you name them with `--browser-allow-host`" (1.96.0). Password fields are hidden from page snapshots (1.99.0).

## How it works

- Devices (1.130.0, command line and SDK): `open` takes `device` (screen preset, landscape, zoom, scheme, locale). Pixel density, touch and language are fixed when a browser starts, so a new device starts a new browser with the same cookies and local storage; the screenshot and popup counts carry over, so switching resets no limit. Code: `src/core/browser-device.ts`, `src/sdk/browser-device-session.ts`.
- Operations ([TOOLS](../../TOOLS.md)): `open`, `snapshot`, `click`, `type`, `press`, `wait`, `screenshot`, `resize`, `console`, `network`, `close`. `snapshot` returns visible text and an accessibility tree with `[ref=eN]` refs, focus, viewport and sideways overflow. `resize 390` is a phone.
- Limits (`src/sdk/browser-tool.constants.ts`): one page by default (`maxPages`, at most 5); 30 s to navigate, 10 s to find an element; 10 minutes of browser use per run by default (`maxRunMs`, at most 60 minutes); no single call longer than 60 s; 30 screenshots of 8 MB at most; typed text 2,000 characters; http and https only; downloads refused; wait at most 30 s.
- Network rules: private, loopback and local hosts refused unless listed; every request and redirect hop is checked; the browser cannot be tricked into private addresses through WebSockets or look-alike names (1.99.0). A local egress proxy enforces this (`src/sdk/browser-egress-proxy.ts`, `browser-egress-policy.ts`).
- Output is redacted and marked untrusted; the typed `text` appears in the event stream, so never let the model type real credentials ([TOOLS](../../TOOLS.md)).
- A stuck page can no longer freeze the agent (`src/sdk/browser-call-deadline.ts`, 1.99.0).
- Permission: click is `network-write` (R3) so it is asked in most modes; `close`, `console` and `network` are reads ([PERMISSION_MATRIX](../../PERMISSION_MATRIX.md)).
- Engines (2026-12-23, both tools): `chromium` by default, `firefox`, or the installed `chrome` or `msedge`. Panel: `engine` on `launch`, default from the user setting `clawAI.browser.engine` (default `chromium`). Command line: `device.engine`, default from `CLAW_BROWSER_ENGINE` or the SDK's `browser.engine`. Nothing is downloaded; an absent engine answers with `npx playwright-core install <engine>`. `webkit` is refused with a reason. Code: `src/core/browser-engine.ts`, `src/sdk/browser-engine-proof.ts`, `src/infrastructure/playwright-browser-launch.ts`.
- Engine proof: before a browser that is not Playwright's own Chromium (`CLAW_BROWSER_PATH` included) opens a page, it is pointed at a listener on this machine. If the listener hears anything, or the proxy did not see the attempt, the browser is closed.
- Devices in the panel (2026-12-23): `new-context` takes the same `device` object as the command line, from one table in `src/core/browser-device.constants.ts`. `rtl: true` forces every page right to left.
- Panel browser (1.129.0): the same egress proxy guards every connection (`src/infrastructure/browser-session-egress.ts`). It stays visible so the user can take over. Details: [SECURITY](../../SECURITY.md), "The agent browser and your network".
- Key files: panel `src/infrastructure/browser-tool-executor.ts`, `playwright-browser-driver.ts`, `playwright-browser-state-capture.ts`, `src/core/browser-operation.ts`, `browser-origins.ts`, `browser-reference.ts`, `src/services/browser-controller-service.ts`, `attach-browser-command.ts`; SDK `src/sdk/browser-*.ts`.
- Screenshots are uploaded and named in the tool result `fileIds` (covered by the receipt hash); chat-service checks ownership and attaches them to the next turn for a vision model, or adds a text note for models without vision (F030).

- Which addresses count as inside is [one table](../../SECURITY.md#which-addresses-count-as-inside), shared with every other guard.
- The dev-server readiness probe (`wait-ready`) follows the browser's rule since 2026-11-30: a local address needs the user-level `clawAI.browserOrigins`. Since 1.137.0 it connects only to the addresses it judged, and releases the answer once it has the status. Unlike the panel browser, it goes through the editor's proxy when one applies ([pinning](../../SECURITY.md#how-a-connection-is-pinned)).

- What the panel browser saves to disk for review (reports, screenshots, traces) and for how long (`clawAI.browserEvidence.retentionDays`) is in [browser evidence](browser-evidence.md).

## Decisions

- Browser always asked about, in every approval mode, since 1.99.0, after a hardening round: WebSockets, look-alike names, stuck pages, password fields.
- Origin-scoped navigation; downloads off unless policy enables them ([RUNTIME_ONBOARDING](../../RUNTIME_ONBOARDING.md)).
- Computer use stops at the browser: desktop-wide input needs a product decision to approve an OS-level input tool (F030, [PARTIAL_REMAINDERS](../../parity/PARTIAL_REMAINDERS.md)). Alternative: not adding an OS-level tool without a recorded decision.
- WebKit is refused, not weakened (2026-12-23): it has no launch switch that turns off WebRTC and other direct connections, which a proxy never sees. Firefox has them as preferences, which are set and WebRTC is checked.
- The default engine is a user-level setting only: a repository must not pick which program starts.
- Playwright is the single driver; the dependency loads only when used (1.98.0 "smaller, faster install").
- One `device` object instead of five arguments (1.130.0): five cost 178 more characters on every message; the compact form fits the existing size budget, so no budget was raised.
- The panel reuses the command-line egress proxy instead of checking requests in the page (1.129.0). Why: request hooks see names, miss redirects, WebSockets and workers. Cost accepted: an app that calls a second local port needs that origin allowed.
- Hosts for a plan agent are narrowed by the run's own `--browser-allow-host` list ([ORCHESTRATION](../../ORCHESTRATION.md)).

## History

- 2026-08-02: browser capability advertised only when the host can provide it (0.40.0, [MIGRATION_0.40](../../MIGRATION_0.40.md)).
- 2026-09-10: workspace-named browser sites (1.29.0, F036 narrowed).
- 2026-09-15: tests for browser, elevation and process dispatch (1.53.0).
- 2026-09-29: browser click, type, scroll, screenshot in the panel (1.81.0).
- 2026-09-30: screenshots to vision models (1.83.0).
- 2026-10-02: `browser.page` in the CLI and SDK (1.96.0); hardening (1.99.0).
- 2026-11-29 (1.130.0): before, only the window size could change; now the screen, density, touch, zoom, colour scheme and language can be chosen. Requested by the owner (a browser with device views, 2026-11-28). The screen sizes are the ones in the owner's brief.
- 2026-11-29 (1.129.0): the panel browser had no network guard beyond the address the agent asked for, and an allow-listed host could reach cloud metadata. Both closed. Found while auditing the program's browser SSRF requirement (owner: security first, 2026-11-28). An automated review of the first version (1.128.0, never published) then found that workspace entries and listed public names could point inside, and that an IPv6 entry also matched another address; both fixed. The real-browser test now runs headless, because the owner's rule forbids opening windows.

- 2026-12-23: engines, devices in the panel and forced right-to-left, requested by the owner. Why: a page that works in one browser can break in another, and Arabic or Persian users see a mirrored layout. Before: Chromium only, and the panel could change only the window size. Also closed: a panel snapshot could show what a password field held; it is now hidden, as on the command line.
- 2026-11-30: SSRF hardening, requested by the owner after an earlier review found IPv6 gaps. Business why: the agent must not be usable to read a user's network or cloud credentials. Before: the readiness probe, which most modes run without asking, accepted any address a workspace listed in `clawAI.browserOrigins`, private and metadata ones included; names resolving to several reserved IPv6 and IPv4 ranges counted as public; several metadata spellings opened for a listed host. After: the probe uses the browser's rule, and one range table answers for every guard. Cost accepted: a local dev server listed only by a workspace now needs the origin in user settings (a browser approval does not carry to the probe). Rejected: keeping a loopback exception for the probe, as a repository could then probe local services.
- 2026-11-30 (1.137.0): the probe is pinned. Before: it checked the name and `fetch` resolved it again, with no TLS to limit a plain `http` target. After: `pinnedFetch`, every judged address offered. Tests: `dns-rebinding`, `server-readiness-service`.

## Tests and evidence

- 2026-11-30: `ssrf-address-hardening`, `ssrf-probe-and-oauth`, `ssrf-entry-points`. Before the fix 213 of the first two files' 399 cases failed. Unit tests only; not run in a real editor window or a real browser.

- `tests/unit/browser-tool.test.ts` (with `browser-tool.helpers.ts`), `browser-toolkit`, `browser-tool-url`, `browser-origins`, `browser-reference`, `browser-coordinate-operations`: operations and origins.
- Security: `browser-adversarial`, `browser-address-hardening`, `browser-egress-policy`, `browser-egress-proxy`, `browser-headless-args`, `browser-injection-pipeline`.
- `tests/unit/browser-live-pages.test.ts`, `browser-observation-uploader.test.ts`, `playwright-page-actions.test.ts`, `attach-browser-command.test.ts`, `vision-prompt-images.test.ts`.
- 2026-12-23: `browser-engine.test.ts` (fake browsers) covers engines, the proof, devices in the panel and the user-only setting. NOT verified: no real Firefox, Chrome or Edge was started, and nothing was run when this was written.
- 1.130.0: `browser-device.test.ts` (real headless Chromium for the page-side facts; skipped where no Chromium is installed).
- 1.129.0: `editor-browser-network-guard.test.ts`; `tests/integration/playwright-browser-driver-real.test.ts` passed 3 of 3 on headless Chromium on 2026-11-29 (a redirect, a page request and a WebSocket to an unlisted local port were refused; the target got no connection). The WebSocket case was added after 1.129.0 was published.
- Hardening claim: "after about 300 attack rounds" (1.99.0, applied to the script screen, process watcher and code checker, plus browser fixes).
- Live proof: the changelog does not record a live run of `browser.page` against a real app. Live scenarios are in [LIVE_TOOL_SCENARIOS](../../LIVE_TOOL_SCENARIOS.md). [TESTING](../../TESTING.md) says a claim about real browsers needs the host lane or a recorded manual run.

## Known gaps and risks

- Needs a separate Chromium install; missing it gives a message with the install command. In the SDK, `CLAW_BROWSER_PATH` points at an existing Chrome or Chromium.
- One page only; no downloads.
- Devices are emulated, not real devices. Firefox has no mobile layout mode: it keeps the screen size, density and touch. WebKit is not offered. PDF export works in Chromium-based engines only.
- Typed text is visible in the event stream.
- No desktop-wide computer use (F030 PARTIAL).
- The panel browser does not use a corporate HTTP proxy (1.129.0).

## Open questions

- GAP: Should the tool bundle or auto-install Chromium?
- GAP: Was a hosted or headed browser option considered?
- GAP: Where is a live browser proof recorded?
- GAP: The 10-minute and 30-screenshot caps: who set them?

## Review when

- A browser operation, limit in `src/sdk/browser-tool.constants.ts`, or the settings `clawAI.browserOrigins` and `clawAI.browser.engine` change.
- The egress rules in [SECURITY](../../SECURITY.md) change.

Last verified: 2026-12-24 against version 1.148.0.
