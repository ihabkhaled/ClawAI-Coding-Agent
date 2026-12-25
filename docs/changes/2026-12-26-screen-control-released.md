# Screen control released and on by default (1.161.0)

Requested by the owner: released and on by default once all 55 misuse cases pass on an isolated machine. The CI job
`Screen control release gate` passed on `9400a996`.

## Why

- **Business:** rival agents can test desktop programs; we can offer it too, only inside a sandbox we can defend.
- **Product:** a user should not have to find a hidden setting to use a released tool.
- **Technical:** every other gate stays, and a closed gate removes the tool from the run, so shipping the default
  before the image exists offers nothing broken.

## Before and after

| Before                                                         | After                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------- |
| `DESKTOP_SCREEN_RELEASED = false`                              | `true`                                                  |
| `clawAI.desktopUse.enabled` hidden, default off                | in settings, default on                                 |
| `.image` and `.allowTerminals` hidden                          | in settings, same defaults                              |
| The CI lane switched the constant on for its own build         | the source is on; `check` requires 55 of 55 to package  |
| Image workflow: one job with `packages: write`, actions by tag | a read-only check job and a publish job, actions pinned |

Unchanged: workspace trust, Plan mode, organization policy, approval of every operation, kill key, limits, image
requirement.

## Not usable yet

No image is published or pinned, and `agent.desktopControlAllowed` is off by default. Steps:
[desktop control](../wiki/features/desktop-screen.md). Decision: [ADR 0010](../adr/0010-desktop-computer-use.md).
