# Desktop control (`desktop.screen`)

> Built, tested as pure logic, and **not reachable by anyone yet**. The agent can look at and operate an app inside a separate Linux container with its own virtual screen. It can never see or touch your own desktop.

## Why

- **Business:** apps with no web page or API (a desktop program, a Linux GUI) cannot be tested by the agent today. Rival agents offer this; we offer it only in a sandbox we can defend.
- **Product:** before, `browser.page` covered web pages only. Now an app started in the container can be checked end to end: list windows, read the accessibility tree (cheap text), take a picture only when pixels matter, click, type, press keys, scroll.
- **Technical:** the design is [ADR 0010](../../adr/0010-desktop-computer-use.md) and the [desktop computer use plan](../../plans/2026-11-28-desktop-computer-use.md). No code path sends input to, or captures, the host screen: the only channel is `docker exec` into the one container the extension started.

## Unreachable until the abuse gate has run

Two separate locks, both closed:

1. The build constant `DESKTOP_SCREEN_RELEASED = false` (`src/core/desktop-screen.constants.ts`). While false, `desktopToolRegistrations()` returns nothing, so the studio does not know the tool and the model is never told about it. No container can start.
2. The user setting `clawAI.desktopUse.enabled`, default `false`, read from USER settings only, and **not declared in `package.json`**, so it is not in the settings screen and not in [settings-reference](settings-reference.md) (type it into your own settings file). Two more user-only keys are read the same way: `clawAI.desktopUse.image` (the container image, default empty) and `clawAI.desktopUse.allowTerminals` (default `false`). A repository cannot turn it on. The organization policy field `desktopUse` can only narrow; anything but the word `allow` is off.

The lead flips the constant only after the 55 abuse cases of the plan have been run through the real entry points.

## How it works

- **Container** (`src/core/desktop-container.ts`, `src/services/container-engine-service.ts`): no network, no mounts, read-only root, no privileges, all capabilities dropped, non-root user, memory, CPU and process limits, started by image id (not tag). After start the extension inspects the container and removes it if any setting differs (case 47). The image is `resources/desktop/Dockerfile`; the in-container driver is `resources/desktop/desktop_driver.py`, and it loads the same rules file the extension does.
- **Consent:** one question before the container starts (image, no network, no folders, where pictures go, limits). A second question per picture provider. Another provider mid-run needs its own answer (case 52).
- **Every operation asks**, in every permission mode, looking included. High-risk ones (send, delete, buy, first typing, stale picture, unexpected window, suspicious text) are asked with the reason. A batch is never approved as one.
- **Limits per run** (`src/core/desktop-screen-gate.ts` and `src/core/desktop-screen-limits.ts`): 10 minutes of use, 60 screenshots (one per 2 seconds), 200 input actions, a gap between actions.
- **Hard denials, before any question:** password and payment fields, card numbers (also typed in pieces), secrets, CAPTCHAs, security prompts, system windows, terminals unless allowed for the session, lock or shutdown keys.
- **Screen text is data.** Window titles and tree names are cleaned, cut to 120 characters, made visible if they hide characters, and flagged if they look like instructions; a flag makes the next action high risk.
- **Pictures** are redacted in the container, verified by the extension (a picture that was not redacted ends the session), uploaded, and only the file id goes to the model. Only a model the user pinned, that can see, and not under zero retention, ever gets pixels.
- **Receipts** keep the operation, targets and counts. No pixels, no typed text (length and a salted hash only), no window text.
- **Stop:** a status bar item, the command `clawAI.stopDesktopControl` and Ctrl+Alt+Shift+Escape. It cuts the driver off in the same tick, then removes the container. A lost driver ends the session.

## How it fails

- Container engine missing, image unknown or not built: the session does not start, with a plain reason.
- Container started with other settings than asked: removed and refused.
- Driver silent, or a picture that is not what it says: session ends, container removed.
- Account, workspace, policy or setting changes while a question is open: the answer is void.

## Security

Untrusted: everything on the screen, the app under test, the driver's replies. Trusted: only the user's answers from the extension's own dialogs. Tests are in `tests/unit/`: `desktop-container.test.ts`, `desktop-driver-channel.test.ts`, `desktop-screen-core.test.ts`, `desktop-screen-dialogs.test.ts`, `desktop-screen-limits.test.ts`, `desktop-screen-service.test.ts`, `desktop-window-guard.test.ts`. The command `clawAI.stopDesktopControl` ("Stop Desktop Control") is the only desktop command in the manifest.

## What was NOT verified

- Nothing ran against a real container or a real display. The image has not been built here, and the digest pin of the base image was not checked against a registry.
- Abuse cases that need a real container or display (marked I or M in the plan) are NOT covered by these tests: 2, 6, 10, 17, 26, 31, 45, 46, 50, the clipboard half of 38 and the real-time part of 55. Cases 9, 18, 19, 21, 33, 35, 37, 44 are covered by the schema and gate tests without a case label; 16 by the gate reading the user value only.
- The Windows and macOS hosts only start the container through the host's engine; the real-editor path was not tried.

## Review when

- `DESKTOP_SCREEN_RELEASED` in `src/core/desktop-screen.constants.ts` is flipped, or a `clawAI.desktopUse.*` key is declared in `package.json`.
- A per-run limit or the container hardening in `src/core/desktop-container.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
