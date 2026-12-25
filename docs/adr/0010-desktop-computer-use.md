# ADR 0010: desktop computer use is an opt-in, approval-gated tool that runs in a dedicated container

- Status: Accepted (2026-11-28, owner decisions below). Updated 2026-12-24: **built, not released.** The tool, the container and the abuse-case tests exist, and the build constant `DESKTOP_SCREEN_RELEASED` (`src/core/desktop-screen.constants.ts`) is `false`, so no one can reach it; the release lead flips it only after the 55 abuse cases have run through the real entry points (`docs/wiki/features/desktop-screen.md`)
- Abuse gate, run 2026-12-24: 50 passed, 4 failed (cases 21, 31, 43, 48), 1 not run (55, kill key). Not released. The four failures are fixed and unit tested since. On 2026-12-25 five lab runs in a row gave 55 of 55; CI has not run them on a release commit, so the gate is not passed. Since 2026-12-25 the kill and dead-man limits are timed on the container's processes, with removal by the engine required separately (same results file). See `docs/changes/2026-12-24-screen-control-misuse-results.md`
- **Updated 2026-12-26 (1.161.0): released and on by default.** See "Release (2026-12-26)" below. It replaces "off by default" in decision 3 and in owner decision 2
- Date: 2026-11-28
- Asked by: the owner, 2026-11-28 (decision: yes, design it, with its own sandbox and threat model, before any code)
- Resolves: the F030 "Computer use" decision row in `docs/parity/PARTIAL_REMAINDERS.md` and `docs/ROADMAP.md` (next increment 3)
- Relates to: `docs/plans/2026-11-28-desktop-computer-use.md` (full design and threat model), ADR 0003 (permission modes under an organization ceiling), ADR 0007 (secure by default), `docs/SECURITY.md`, `docs/THREAT_MODEL_RUNTIME_V2.md`, `docs/RULES.md` rules 14, 14a, 14b, 15, 16

## Release (2026-12-26)

The owner decided that screen control is released and on by default once all 55 misuse cases pass on an isolated machine; the CI job `Screen control release gate` passed on `9400a996`. So `DESKTOP_SCREEN_RELEASED` and the default of `clawAI.desktopUse.enabled` are `true`.

- Unchanged: user settings only (a repository cannot set it), the organization policy (only the word `allow` opens it), workspace trust, Plan mode, the image requirement, consent, approval of every operation, the kill key and the limits. Decision 3 still holds that no permission mode, repository, plugin or project file switches it on.
- On by default is safe to ship because a closed gate removes the tool from the run: the model is never told about it. Today two gates are closed for a normal user: no desktop image is published or pinned yet, and the server setting `agent.desktopControlAllowed` is off by default. See [desktop control](../wiki/features/desktop-screen.md).
- The CI job now holds every later release to 55 of 55.

## Context

`browser.page` clicks, types, scrolls and takes screenshots inside one headless Chromium page, and screenshots reach vision models. Nothing in the extension can operate a desktop application, a native dialog or an installer. F030 stayed PARTIAL because desktop-wide input needs an approved OS-level input tool, an approval class and a platform sandbox, and "without that the extension must not add one".

The owner decided on 2026-11-28 to design it. A tool that moves the mouse and types can do anything a user can do on the screen it reaches. The published guidance of the vendors that ship similar tools agrees on the main controls: a dedicated VM or container with minimal privileges, no sensitive data, a limited network, human confirmation for consequential actions, and a defence against prompt injection from screen content (Anthropic computer use documentation at https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool; OpenAI Operator at https://openai.com/index/computer-using-agent/; Cursor cloud agents at https://cursor.com/docs/cloud-agent). Details of some platform APIs were not read on official pages and are marked UNCONFIRMED in the design.

## Decision

1. Add one tool, `desktop.screen`, with bounded operations: screenshot, windows, focus, move, click, drag, type, key, scroll, tree, wait, stop. No raw mouse down or up, no key holds, no clipboard, no shell, no program launch.
2. **It runs in a dedicated Linux container with a virtual display** by default. It does not control the user's own desktop in this version. A local desktop mode needs its own later ADR.
3. **A new grant class `desktop`.** Off by default (`clawAI.desktopUse.enabled` is false). Never switched on by choosing a permission mode, by a repository, by a plugin or by project config. The organization policy gets a `desktopUse` field that can only narrow; a missing or unreadable policy keeps the tool off.
4. **Asked in every permission mode** that allows it; denied in Plan. No "always allow". One consent dialog per session names the image digest, network rule, screenshot provider, limits and kill key. High-risk actions are confirmed every time.
5. **A visible indicator and a kill key** that stops input and ends the container in under one second, plus a dead-man switch.
6. **Hard denials below approval**: password and secret fields, payment fields and pages, OS security prompts, CAPTCHAs, other users' apps, system settings, terminal windows unless allowed for the session, dangerous key combos, host access.
7. **Data handling**: screenshots redacted and downscaled inside the container, never stored by default, never sent to a provider without per-provider, per-session consent. Typed text is journaled as length and hash only.
8. **Screen content is untrusted data**, wrapped, checked for instruction-like text, and a flag moves the rest of the run to confirm-every-action.
9. **No native module in the extension.** Input injection lives in a helper inside the container image.
10. Rollout behind a flag with several kill switches, after a recorded spike, with a 55-case abuse list as a gate.

## Alternatives considered

### A. Browser only, forever

- For: nothing new to attack; `browser.page` already has an egress proxy, origin rules and 300 attack rounds of hardening (`docs/wiki/features/tool-browser.md`).
- Against: cannot test desktop apps, native dialogs, installers or Electron shells; F030 stays open; competitors ship desktop control in a VM (Cursor cloud agents control the desktop in their VMs; source above).
- Verdict: kept as the first choice for web pages, but not accepted as the only answer.

### B. Local desktop (inject input into the user's session)

- For: works with every local app, no container needed.
- Against: the agent reaches every window, account and secret on screen; a wrong click can send mail or delete files; needs broad OS permissions (macOS Accessibility and Screen Recording, UNCONFIRMED from an official page in the design; Windows input subject to UIPI per the SendInput page); native binaries on Windows may be blocked by Smart App Control; Wayland needs a portal dialog or root-level uinput access.
- Verdict: rejected for version 1. May return as a separate opt-in with its own ADR.

### C. Full VM only

- For: strongest isolation, can run Windows and macOS guests.
- Against: heavy, licensing, hypervisor requirements, hard to ship from an extension, slow to start.
- Verdict: not for version 1. A container gives most of the isolation for Linux apps at a fraction of the cost. A VM can be added behind the same helper contract later.

## Consequences

Good:

- The blast radius is the container. Hard denials are enforceable because the screen holds only the app under test.
- No new native dependency in the extension, so no new Smart App Control exposure for users.
- Testable in CI with a fake display.
- Fits the existing rules: policy only narrows, outcomes are ask or deny, every tool goes through the same gate, redaction and approval.

Costs:

- Needs Docker or Podman. Linux GUI apps only in version 1.
- A helper and an image to build, sign, scan and keep updated.
- New permission rows, a new organization policy field, a new setting, new l10n strings in 12 locales, a new wiki page, a threat model addendum.
- Each run is slower and costs vision-model calls; caps bound it (200 input actions, 60 screenshots, 10 minutes, per run).
- Redaction of text inside pixels is best-effort; users are told so.

Risks that remain: prompt injection through pixels, provider handling of screenshots, a user approving a bad action. See the threat model in the design document.

Nothing here is built. The use of X11 input and AT-SPI inside the container is an assumption until the spike is recorded.

## Stale triggers

Revisit this ADR when any of these happen:

- The owner answers the open questions in the design (section 17) in a way that differs from the recommended defaults, especially runtime location, who may enable it, or screenshot providers.
- The spike shows that input injection or the accessibility tree does not work reliably in the container.
- The permission model changes (new modes, a change to the organization ceiling, ADR 0003 or ADR 0007 superseded).
- The VS Code engine floor changes, or the extension adds a required native module.
- A provider changes its published computer use limits, safety guidance or screenshot limits (the cited pages), or a provider enables a classifier or monitor we could rely on.
- A local desktop mode, a VM mode or a hosted runner (F098, F100) is proposed.
- A security incident, a bypass of a hard denial, or any pen-test case that fails.
- Windows Smart App Control, macOS permission or Wayland portal behaviour changes in a way that affects a future local mode.
- `browser.page` gains desktop-like abilities, or is removed.

## Owner decisions (2026-11-28)

1. **Runtime for version 1:** the isolated Linux container with a virtual display only. The user's own desktop
   needs a separate decision and ADR later.
2. **Who enables it:** user opt-in, off by default; an organization policy can forbid it; no policy keeps it off.
3. **Screenshots go to:** only the providers already used for image understanding and browser screenshots, with
   consent per provider.
4. **Limits per run:** 10 minutes, 60 screenshots, 200 input actions; cost on its own receipt line; a kill key stops it.
