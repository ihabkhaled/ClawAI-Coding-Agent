# ADR 0014: sandbox domain rules are enforced by a proxy, and Windows waits for a spike

- Status: domain rules and the offer accepted (2026-12-23). **The Windows part is a desk study, not a proven spike:** nothing in it was built or run.
- Date: 2026-12-23
- Resolves: item 9 of `docs/plans/2026-12-05-feature-backlog.md`, except "on by default", which the owner has not decided
- Relates to: ADR 0007 (secure by default), `docs/THREAT_MODEL_RUNTIME_V2.md`, `docs/SUPPORT_MATRIX.md`

## Context

The command sandbox was opt-in and its host list was not enforced: a sandboxed command with network access could reach any address. On Windows the only mechanism is Docker.

## Decision

1. **The sandbox removes the network; a proxy gives part of it back.** With any domain rule, bubblewrap keeps its own empty network and a small relay inside it leads to a Unix socket; Seatbelt allows one local port. Both end at the egress proxy the browser tool already uses, in our process. A command that ignores the proxy settings has no network.
2. **Order of rules:** deny, then allow, then the shared address table. No rule opens a private, loopback or metadata address. An unreadable rule refuses everything.
3. **Docker gets no network when rules exist.** We do not claim a restriction we cannot enforce.
4. **`auto` still runs without a sandbox when there is none**, as before, and says so in the result and to the user. A named mechanism still refuses. Changing `auto` to refuse would break existing Windows users.
5. **Existing users keep their setting.** A new installation on Linux or macOS gets one offer, only after a trial command has worked in the sandbox.

## Windows options (desk study)

Claims marked (docs) were read on Microsoft's pages on 2026-12-23. The rest is reasoning, to be proven or refuted by the spike.

| Option                           | What it gives                                                                                                                                                                                                           | What stands in the way                                                                                                                                                                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AppContainer                     | File, registry, process and network isolation, with access granted per file and per kind of network (docs)                                                                                                              | Node cannot start one, so a signed native helper is needed. The workspace and every toolchain folder must be granted by changing file permissions. Reaching a proxy on the same computer is believed to be blocked unless exempted. Compilers and package managers may fail. |
| Restricted token plus job object | A token can lose privileges and be checked against a second list of identities, without administrator rights; a job can limit resources and end a group of processes, though children made through WMI escape it (docs) | Neither page describes network control, so domain rules would need another part, such as firewall rules that need an administrator. A write limit again needs permission changes. The token page warns that such programs should run on a separate desktop.                  |
| WSL2                             | A Linux kernel, so the finished bubblewrap path could be reused                                                                                                                                                         | Windows drives are mounted and Windows programs can be started by default (docs), so it is not a sandbox by itself; bubblewrap must run inside it. It uses Linux tools, not the user's Windows ones, and files on Windows drives are expected to be slow.                    |
| Docker                           | Already supported: only the workspace is mounted, no capabilities, no network                                                                                                                                           | Needs Docker and an image, uses Linux tools, and has no domain rules.                                                                                                                                                                                                        |

## Recommendation

1. Keep Docker as the only Windows mechanism, and keep saying so plainly.
2. Spike WSL2 with bubblewrap first. It needs no native code. Measure: is it present, does the trial command pass, can Windows programs still be started from inside, how slow is a real project.
3. Spike an AppContainer helper second, only if Windows-native toolchains are needed. Passing means: npm, git, Python and MSBuild work in a granted workspace, a write outside it fails, a direct connection fails, the proxy is reachable, and permissions are restored after a crash.
4. Do not ship a job object or restricted token under the name "sandbox".

## Consequences

- Host rules cover web traffic that can use a proxy. SSH, databases and other protocols have no network while rules exist.
- HTTPS is not opened, so the proxy judges the host name in the connection request. A site on the same content network as an allowed one could still be reached through it.
- A computer that reaches the internet only through a company proxy cannot use domain rules yet.
- Host sockets under `/run` are hidden with rules. A service socket elsewhere on the disk could still be reached by a bubblewrap command.
- Seatbelt still allows macOS service lookups, as before. A service that fetches on request would be a way around the proxy.
- Nothing here was run on Linux, macOS or Docker. That proof is needed before the owner decides on "on by default".

## Sources

- <https://learn.microsoft.com/en-us/windows/win32/secauthz/appcontainer-isolation>
- <https://learn.microsoft.com/en-us/windows/win32/secauthz/restricted-tokens>
- <https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects>
- <https://learn.microsoft.com/en-us/windows/wsl/wsl-config>
