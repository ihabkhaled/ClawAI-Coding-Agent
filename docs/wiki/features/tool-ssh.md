# ssh.read tool

> The agent can look at a server you listed, read-only, over SSH.

## Business why

- Operating a deployment is part of shipping; a free remote shell is not acceptable.
- _Unknown - ask the owner and record the answer._ (Which customers need it.)

## Product why

- Problem: diagnosing a service needs its status and logs.
- Switch: `<home>/.clawai/ssh-hosts.json` (your home folder, never a workspace) with `enabled: true` ([format](../../CLAWAI_FOLDER_SPEC.md)), read on every call. Command line: `--ssh-read`; SDK: `sshRead`. Tool name `ssh.read`, category `ssh`. There is no VS Code setting for it.
- Operations: `hosts`, `uptime`, `disk`, `memory`, `processes`, `os`, `ports`, `containers`, `service-status`, `service-logs` (up to 500 lines, 100 by default).

## How it works

- Fixed remote commands (`src/core/ssh-read.constants.ts`); at most 32 hosts in a 64 KB list, output at most 64 KB; the two service operations take only units listed for the host.
- `ssh -F none`, pinned keys in a per-call known_hosts, public key only; no forwarding, proxy, ControlMaster, local command or agent; built environment; 60 s; bounded, redacted output; transport errors in fixed words.
- `hosts` is a read; every connecting operation is classed as a network write, so it asks. The card shows host, operation, unit and log line count.
- The inventory, key and `ssh` program may not be inside a workspace folder.

## Decisions

- A file in the user home, so no repository can write it.
- `-o IdentityFile` after an existence check: an unreadable `-i` key made ssh fall back to the default keys.
- Rejected: free commands, mutations, password or agent sign-in.

## History

- 2026-12-05: added, off by default, editor only. Requested by the owner (coding agent wave). Before: no such tool.

- 2026-12-23: command line (`--ssh-read`) and SDK (`sshRead`). Business: a server can be diagnosed from a terminal, where
  operators work. Technical: the editor's executor is reused, so the commands, key pinning and home-only list are the
  same. New category `ssh`, never a default; every connection is asked about and denied with nobody to ask. A sub-agent
  gets it only when its spawn names it, and its parents' folders are refused as places for the list or a key.
  Not verified: no check was run by the author, no live server.

## Where the code is

- `src/core/ssh-read.constants.ts`, `ssh-read-command.ts`, `ssh-read-inventory.ts`; `src/infrastructure/ssh-read-tool-executor.ts`, `ssh-read-process.ts`, `ssh-read-inventory-file.ts`; `src/sdk/ssh-read-toolkit.ts`.

## Tests and evidence

- `tests/unit/sdk-opt-in-tools.test.ts`, `headless-args-opt-in.test.ts` (2026-12-23).

- In `tests/unit/`: `ssh-read-command.test.ts`, `ssh-read-process.test.ts`, `ssh-read-tool-executor.test.ts`.
- Tested, 2026-12-05, on Windows, mocked or on temporary repositories: type check, the unit suite (9107 passed, 8 skipped) and the build. Not run: a real editor window, the extension-host and click-through lanes, a live ClawAI backend or model, a live SSH server, a live API for the contract checks, the Linux gate, macOS.

## Known gaps and risks

- Never run against a live SSH server; failure wording matches assumed OpenSSH messages.
- The remote account decides what read-only really means; `containers` needs docker access. Logs can carry secrets.
- Linux servers with systemd only. `clawai orchestrate` does not offer it. Editing the inventory may not offer the tool until the manifest is rebuilt.

## Open questions

- GAP: Should agent signing or approved changes ever be allowed?

## Review when

- A remote command or limit in `src/core/ssh-read.constants.ts` changes, or the host list format changes.
- A live proof against a real server is recorded.

Last verified: 2026-12-24 against version 1.148.0.
