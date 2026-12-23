# 0018. Read-only SSH uses named looks, and API contract checks send only GET and HEAD

Status: accepted, 2026-12-05 (1.140.0); command line and SDK since 2026-12-23.

Requested by the owner (the coding agent wave of 2026-12-05). Live proof is still open.

## Why

- **Business:** operating a deployment is part of shipping, but a free remote shell is not acceptable
  ([ssh.read](../wiki/features/tool-ssh.md)); an API should be shown to match its promise before delivery
  ([workspace.contract](../wiki/features/tool-contract.md)).
- **Product:** diagnosing a service needs its status and logs, not a terminal on the server.
- **Technical:** the new tools extend delivery work without opening a free shell ([change record](../changes/2026-12-05-security-and-opt-in-tools.md)).

## Decisions

1. **`ssh.read` runs fixed remote commands** (uptime, disk, memory, processes, ports, containers, service status and logs)
   at servers the user lists in `~/.clawai/ssh-hosts.json`, a file in the user home that no repository can write. Host
   keys are pinned; every connection asks. Alternatives rejected: free commands, changes on the server, password or agent sign-in.
2. **`workspace.contract` reads an OpenAPI 3 or Postman v2 JSON file** and sends only GET and HEAD to the origin the user gave,
   on hosts the user allows. Alternatives rejected: running Postman scripts, YAML (no dependency for it), sending credentials,
   and sending writes from the editor.
3. **Both are off by default**, in the editor first. The command line (`--ssh-read`) and the SDK (`sshRead`) were added on 2026-12-23
   by reusing the editor's executor, so commands, key pinning and the home-only list are the same.

## Consequences

- `docs/PERMISSION_MATRIX.md` does not list the two tools: its scan reads literal operation names only (known gap in the change record).
- Not verified against a live SSH server or a live API.
- Tests: `tests/live-process/ssh-read.live.test.ts` and `tests/live-process/api-contract.live.test.ts` need containers; the unit tests do not.
