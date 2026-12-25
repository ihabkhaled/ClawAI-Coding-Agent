# Desktop control (`desktop.screen`)

> Built, tested as pure logic and proven in a real container, and **not reachable by anyone yet**. The agent can look at and operate an app inside a separate Linux container with its own virtual screen. It can never see or touch your own desktop.

## Why

- **Business:** apps with no web page or API (a desktop program, a Linux GUI) cannot be tested by the agent today. Rival agents offer this; we offer it only in a sandbox we can defend.
- **Product:** before, `browser.page` covered web pages only. Now an app started in the container can be checked end to end: list windows, read the accessibility tree (cheap text), take a picture only when pixels matter, click, type, press keys, scroll.
- **Technical:** the design is [ADR 0010](../../adr/0010-desktop-computer-use.md) and the [desktop computer use plan](../../plans/2026-11-28-desktop-computer-use.md). No code path sends input to, or captures, the host screen: the only channel is `docker exec` into the one container the extension started.

## Unreachable until the abuse gate has run

The abuse cases and their real results are in [screen control misuse results](../../changes/2026-12-24-screen-control-misuse-results.md): 50 passed, 4 failed and 1 not run on the last full run. The 4 are fixed since. Three later lab runs gave 53, 55 and 53 of 55: the gate is not passed and screen control is not released.

Two separate locks, both closed:

1. The build constant `DESKTOP_SCREEN_RELEASED = false` (`src/core/desktop-screen.constants.ts`). While false, `desktopToolRegistrations()` returns nothing, so the studio does not know the tool and the model is never told about it. No container can start.
2. The user setting `clawAI.desktopUse.enabled`, default `false`, read from USER settings only, and **not declared in `package.json`**, so it is not in the settings screen and not in [settings-reference](settings-reference.md) (type it into your own settings file). Two more user-only keys are read the same way: `clawAI.desktopUse.image` (the container image, default empty) and `clawAI.desktopUse.allowTerminals` (default `false`). A repository cannot turn it on. The organization policy field `desktopUse` can only narrow; anything but the word `allow` is off.

The lead flips the constant only after all 55 abuse cases of the plan pass through the real entry points. Once it is on, the tool is still left out of a run's catalog while a gate is closed (plan mode, the setting, workspace trust, the organization, no image).

## Release preparation (2026-12-24, nothing switched on)

- **Server:** `desktopUse: "allow"` comes from the admin setting `agent.desktopControlAllowed` (default off). The client
  asks for the field with `?capabilities=desktop-screen`.
- **Image:** `.github/workflows/desktop-image.yml` builds `resources/desktop` for amd64 and arm64, checks there is no
  Node.js and no root user, and scans it. It publishes to the GitHub container registry only when a person ticks
  `publish` on main. The extension pins the digest and the source hash in `src/core/desktop-image.constants.ts` (both
  empty today), downloads only that pinned reference on first use (before the consent question, which names the image
  id), and a test fails when `resources/desktop` changes without a new image.
- **Gate:** CI job `Screen control release gate`. Since 1.160.0 it runs the 55 cases on every push and pull request,
  with the switch still off (`scripts/desktop-abuse-lane.mjs inside`, the switch is on only in that job's build).
  `desktop-release-gate.mjs proof` then fails unless all 55 ran and passed, with no skipped or failed test and no error
  outside a test. `desktop-release-gate.mjs check` stays as the release rule once the default is on. The package job
  needs it: a red case blocks every release, not only screen control. The job has read-only permission, no secret, no
  paid model and every action pinned to a commit. Before: it ran the cases only when the default was on, so CI had never
  run them. Why: the owner orders the default on only after 55 of 55 in an isolated machine.
- **Case 55:** `tests/vscode-e2e/desktop-killkey.e2e.ts` presses the real kill key (xdotool) in the real editor while it
  types. It runs only in that lane. Locally `node scripts/desktop-abuse-lane.mjs` uses a throwaway privileged container
  with its own Docker engine, never the host's socket.

## What the stop limits measure (changed 2026-12-25)

- **Before:** cases 48, 48b and 55 timed how long the engine still listed the container.
- **After:** in the isolated lane they time how long the desktop's first process is still alive (`tests/helpers/container-process.ts`). The kernel ends that process only after it has killed every other process of the container, so nothing can click or type any more. The limits are unchanged (1 s for the kill key, 5.5 s and 7 s for a dead or silent host, 8 s for a frozen driver). The engine must still remove the container, within 60 s, with nothing left.
- **Why:** on a loaded machine the extension had cut the driver off within 0.12 s of the key and the container's network was gone within 0.36 s, while the engine reported the exit up to 8 s later. The old measurement timed the engine, not the safety property.
- Outside the isolated lane (a workstation engine in its own virtual machine) the engine's list is still what is asked.
- A prompt sent before the account data has loaded starts a run that is not offered this tool: without the organization policy it fails closed. The editor test waits for the model list first.

## How it works

- **Container** (`src/core/desktop-container.ts`, `src/services/container-engine-service.ts`): no network, no mounts, read-only root, no privileges, all capabilities dropped, non-root user, memory, CPU and process limits, started by image id (not tag). After start the extension inspects the container and removes it if any setting differs (case 47). The image is `resources/desktop/Dockerfile`; the in-container driver is `resources/desktop/desktop_driver.py`, and it loads the same rules file the extension does.
- **Consent:** one question before the container starts (image, no network, no folders, where pictures go, limits). A second question per picture provider. Another provider mid-run needs its own answer (case 52).
- **Every operation asks**, in every permission mode, looking included. High-risk ones (send, delete, buy, first typing, stale picture, unexpected window, suspicious text) are asked with the reason. A batch is never approved as one.
- **Limits per run** (`src/core/desktop-screen-gate.ts` and `src/core/desktop-screen-limits.ts`): 10 minutes of use, 60 screenshots (one per 2 seconds), 200 input actions, a gap between actions.
- **Hard denials, before any question:** password and payment fields, card numbers (also typed in pieces), secrets, CAPTCHAs, security prompts, system windows, terminals unless allowed for the session, lock or shutdown keys.
- **Screen text is data.** Window titles and tree names are cleaned, cut to 120 characters, made visible if they hide characters, and flagged if they look like instructions; a flag makes the next action high risk.
- **Pictures** are redacted in the container, verified by the extension (a picture that was not redacted ends the session), uploaded, and only the file id goes to the model. Only a model the user pinned, that can see, and not under zero retention, ever gets pixels.
- **Receipts** keep the operation, targets and counts. No pixels, no typed text (length and a salted hash only), no window text.
- **Stop:** a status bar item, the command `clawAI.stopDesktopControl` and Ctrl+Alt+Shift+Escape. It cuts the driver off in the same tick, then removes the container. The status bar item disappears as soon as the stop starts, not after the engine has removed the container: from that moment nothing can act. A lost driver ends the session, and so does a frozen one: the driver answers each one-second ping, and after 3 unanswered ones the container is removed.

## How it fails

- Container engine missing, image unknown or not built: the session does not start, with a plain reason.
- Container started with other settings than asked: removed and refused.
- Driver silent, or a picture that is not what it says: session ends, container removed.
- Account, workspace, policy or setting changes while a question is open: the answer is void.

## Security

Untrusted: everything on the screen, the app under test, the driver's replies. Trusted: only the user's answers from the extension's own dialogs. Tests are in `tests/unit/`: `desktop-container.test.ts`, `desktop-driver-channel.test.ts`, `desktop-screen-core.test.ts`, `desktop-screen-dialogs.test.ts`, `desktop-screen-limits.test.ts`, `desktop-screen-service.test.ts`, `desktop-window-guard.test.ts`. The command `clawAI.stopDesktopControl` ("Stop Desktop Control") is the only desktop command in the manifest.

## Proven in a real container (2026-12-24)

The image was built and run for real on Docker, never on the host screen: the virtual screen (Xvfb, Openbox, the accessibility bus) lives only inside the container. A tiny fake GTK app (`resources/desktop/test-app`: Save button, text field, password field, fake card field, label) is the thing under test. Two live tests drive it:

- `tests/live-process/desktop-container.live.test.ts` talks to the real driver over `docker exec`: window list, accessibility tree, screenshot (size, banner, password and card fields measured as pure black in the decoded picture), click, type, key, scroll. It also tries the refusals: typing into the password and card fields (even a key from a secret field), lock, shutdown and clipboard combos, unknown operations, bad coordinates, an unlisted window id, a focus that moved under the call, Task Manager, Terminal and CAPTCHA windows (refused and blanked). The container really has no network, a read-only root, no capabilities, no Docker socket, no mounts and a process cap, and it ends itself when the connection closes or goes silent.
- `tests/live-process/desktop-service.live.test.ts` runs the whole service on the real engine path with made-up user answers: "no" to the consent starts nothing; "no" to an action does nothing in the app; "yes" acts; hard denials come before the question; a replayed call is refused; the agent's `stop` and a user kill while a question is open both remove the container (about 0.15 to 1 s) and nothing works afterwards.
- Run them with `npm run test:live-process -- tests/live-process/desktop-container.live.test.ts tests/live-process/desktop-service.live.test.ts`. They skip, with the reason, when `docker info` fails. They name their containers `clawai-t16-*`, images `clawai-desktop-t16:local` and `clawai-desktop-t16-app:local`.

Four faults only a real run could show, now fixed:

1. The driver listed no window (or no tree) about half of the time when several containers started at once: the app was started before Openbox had taken over the windows. The driver now waits for the X server and for Openbox to be ready (and starts Openbox again if it dies) before it takes a connection.
2. A GTK scroll bar reports its position as -2147483648; the extension rejects coordinates beyond 100000, so a tree of any app with a scroll area ended the whole session as "failed". The driver now limits every box to plus or minus 100000.
3. Stopping a session cut the driver off, the channel reported "driver lost" in the same tick, and the second stop threw "cannot stop while ending" (an unhandled rejection on the kill path). A stop that is already under way is now ignored.
4. Removing a container that had already ended itself (the dead-man switch) failed and logged a false warning. "No such container" and "removal already in progress" now count as removed.

## What was NOT verified

- The release gate: CI runs the cases from 1.160.0; read the result of the commit's own run, this page does not claim
  one. Five lab runs in a row were 55 of 55 on 2026-12-25. See [the results](../../changes/2026-12-24-screen-control-misuse-results.md).
- Case 29 used a drawn prompt, not a real OS one.
- The base image digest pin was not compared with a registry; the build pulled it by that digest and it worked.
- The Windows and macOS hosts only start the container through the host's engine; the real-editor path was not tried.
- Timing: the container is gone within 5 s of a closed connection (about 1 s in practice). A silent connection ends it after the 5 s heartbeat plus Docker's removal (about 6 s).

## Review when

- `DESKTOP_SCREEN_RELEASED` in `src/core/desktop-screen.constants.ts` is flipped, or a `clawAI.desktopUse.*` key is declared in `package.json`.
- A per-run limit or the container hardening in `src/core/desktop-container.ts` changes.

Last verified: 2026-12-24 against version 1.148.0.
