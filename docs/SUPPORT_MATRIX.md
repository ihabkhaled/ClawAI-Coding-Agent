# Runtime support matrix

What this is: which hosts and operating systems the product targets, and what each tool needs on the machine. How to use it: read the tier before promising a host to a user. It describes product support, not claims of testing performed for a particular build. A release delivery report records the environments actually exercised.

What the repository actually tests: every GitHub job runs on `ubuntu-latest` with Node 22, and the extension-host lane uses the newest stable VS Code under a virtual display ([TESTING.md](TESTING.md)). No job runs Windows, macOS, WSL, Remote SSH, Dev Containers, Codespaces or VS Code Web, and none runs the engine floor (`1.106.0`, a manual run with `CLAW_TEST_VSCODE_VERSION`). Which hosts any past release was walked on by hand: _Unknown - ask the owner and record the answer._

| Environment                                 | Tier             | Workspace execution                       | Browser                           | Containers                       | Elevation                                   | Notes                                     |
| ------------------------------------------- | ---------------- | ----------------------------------------- | --------------------------------- | -------------------------------- | ------------------------------------------- | ----------------------------------------- |
| Windows 11 x64                              | Certified target | Supported                                 | Supported with installed Chromium | Docker Desktop                   | Native helper required                      | Primary desktop target                    |
| Current macOS arm64/x64                     | Certified target | Supported                                 | Supported with installed Chromium | Docker Desktop/compatible engine | Native helper required                      | Current supported VS Code hosts           |
| Ubuntu LTS x64                              | Certified target | Supported                                 | Headless or visible               | Docker/Podman                    | `sudo`, `doas`, or `pkexec` helper required | Interactive authorization only            |
| Fedora current x64                          | Certified target | Supported                                 | Headless or visible               | Docker/Podman                    | `sudo` or `pkexec` helper required          | Interactive authorization only            |
| Debian stable x64                           | Certified target | Supported                                 | Headless or visible               | Docker/Podman                    | `sudo`, `doas`, or `pkexec` helper required | Interactive authorization only            |
| WSL2                                        | Certified target | Remote workspace semantics                | Forwarded/local browser           | Engine-dependent                 | Interactive Linux helper                    | No implicit Windows/Linux path conversion |
| VS Code Remote SSH                          | Certified target | Executes on remote extension host         | Forwarded/local when declared     | Remote engine                    | Remote interactive helper                   | Credentials remain owned by VS Code/OS    |
| Dev Containers                              | Certified target | Executes inside container                 | Forwarded/local when declared     | Declared engine only             | Usually unsupported                         | Target reconnect invalidates approvals    |
| Codespaces                                  | Preview          | Remote workspace semantics                | Forwarded browser                 | Environment-dependent            | Unsupported                                 | Capabilities degrade visibly              |
| VS Code Web / virtual workspace             | Preview          | Read-only unless provider declares writes | Browser-host dependent            | Unsupported                      | Unsupported                                 | No guessed filesystem capability          |
| Kali, Arch, Alpine, openSUSE, CentOS-family | Best effort      | Capability-probed                         | Capability-probed                 | Capability-probed                | Unsupported unless helper is verified       | No release certification claim            |
| Headless elevation                          | Unsupported      | N/A                                       | N/A                               | N/A                              | Denied                                      | Native consent cannot be bypassed         |

“Certified target” requires the matching release’s UAT evidence before a build may claim it was certified. Missing evidence downgrades that build to `unverified` even when the platform is a supported product target.

## Requirements and optional dependencies (verified 2026-12-24 against 1.148.0)

- **VS Code engine:** `^1.106.0` (`engines.vscode`), raised from `^1.98.0` in 1.122.0 so the chat can live in
  the Secondary Side Bar. VS Code 1.98 to 1.105 no longer receives updates. Node `>=22.13.0` is required
  to build (`engines.node`), and by the headless CLI and SDK (`dist/headless.mjs`, `dist/sdk.mjs`).
  The extension also ships native terminal bindings (`node-pty` and
  `@homebridge/node-pty-prebuilt-multiarch`, in `dist/prebuilds`) for the process tool.
- **Command sandbox** (`clawAI.commandSandbox.mode`: `off`, `auto` (the default),
  `bubblewrap`, `seatbelt`, `docker`). Availability is probed by
  `command-sandbox-host-probe.ts`; a helper is probed only on the platform that
  can use it. Network is off unless `clawAI.commandSandbox.allowNetwork`. Site lists
  (`allowedHosts`, `deniedHosts`) work with bubblewrap and seatbelt, not docker. The
  CLI has the same sandbox behind `--sandbox`.

  | OS      | Mechanism                                | Requires                                     | Notes                                                                                       |
  | ------- | ---------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------- |
  | Linux   | `bubblewrap` (`bwrap`), or `docker`      | `bwrap` on PATH, or a Docker engine          | `auto` prefers the OS sandbox: no image, host toolchain kept.                               |
  | macOS   | `seatbelt` (`sandbox-exec`), or `docker` | `sandbox-exec` (ships with macOS), or Docker |                                                                                             |
  | Windows | `docker` only                            | Docker Desktop                               | No OS sandbox exists: `auto` reports none rather than presenting a job object as isolation. |

  A mode that names a mechanism the host lacks stops the command; it does not
  fall back to running unconfined. Verified only by unit tests of the wrappers
  and the probe; no certified-run evidence per OS exists in this repository.

- **Optional tools.** Each degrades to a clear refusal when missing:
  - Jupyter extension (`ms-toolsai.jupyter`) for `workspace.notebook`
    `run-cell` and `run-all`.
  - GitHub CLI `gh`, signed in, for pull requests, review and check monitoring.
  - `osv-scanner`, `npm` or `pip-audit` for the dependency audit; the first one
    present for the manifests found is used.
  - `git` for session worktrees, git marketplaces and checkpoints.
  - An installed Chromium (Playwright) for the browser tool.
  - Docker, only when the sandbox mode or the container tool needs it.
- **Remote and headless.** Remote control, runners and routines need an
  agent-service that has the 2026-09-30 migrations. The SDK and `clawai -p` run
  without VS Code, on Node 22.13 or later, against the same `/api/v1` backend.
- **Zero data retention** blocks uploads, artifact publishing and thread
  sharing on every OS; it is not a platform property.

## Limits

- The tier column is intent. The tree has no per-OS certified-run record; see the note at the top.
- The sandbox wrappers and the probe are covered by unit tests only (`tests/unit`, files named `command-sandbox*`); a real bubblewrap, seatbelt or Docker run is manual.
- The virtual-workspace claim follows `capabilities.virtualWorkspaces` in `package.json` (`supported: true`) and `capabilities.untrustedWorkspaces` (`limited`).

## Where the code and tests are

`package.json` (`engines`, `capabilities`), `src/core/runtime/capability-manifest.ts`, `src/infrastructure/vscode-runtime-target-adapter.ts`, `src/infrastructure/command-sandbox-host-probe.ts`, `src/core/command-sandbox.ts`, `scripts/package-audit.mjs` (checks `@types/vscode` equals the engine floor). Tests: `tests/unit/capability-manifest.test.ts`, `vscode-runtime-target-adapter.test.ts`.

## Review when

- `engines.vscode` or `engines.node` changes, or a CI job gains a new operating system.
- A tier is promoted from Preview or Best effort, or a host is added.
- A tool starts to need a new program on the machine.

Last verified: 2026-12-24 against version 1.148.0.
