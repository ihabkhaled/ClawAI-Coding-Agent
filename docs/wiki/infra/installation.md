# Installation

<!-- akinator:generated:begin -->
<!-- Facts extracted from the tree. This block is rewritten on every run;
     write outside it. -->

### Install commands

| Package manager | Command  | Detected from       |
| --------------- | -------- | ------------------- |
| `npm`           | `npm ci` | `package-lock.json` |

### Run and test commands

| Command         | Purpose | Detected from  |
| --------------- | ------- | -------------- |
| `npm run build` | build   | `package.json` |
| `npm test`      | test    | `package.json` |

### Runtime versions

| Runtime  | Version     | Where          |
| -------- | ----------- | -------------- |
| `node`   | `>=22.13.0` | `package.json` |
| `vscode` | `^1.106.0`  | `package.json` |

### Prerequisites

| Prerequisite | Implied by          |
| ------------ | ------------------- |
| `node`       | `package.json`      |
| `npm`        | `package-lock.json` |
| `vscode`     | `package.json`      |

### Docker

Nothing detected.

### Manual already written (adopted, not duplicated)

| Section                 | Where                                    |
| ----------------------- | ---------------------------------------- |
| Running commands safely | [README.md:68](../../../README.md#L68)   |
| System requirements     | [README.md:188](../../../README.md#L188) |
| Quick start             | [README.md:197](../../../README.md#L197) |

Regenerate with: `python skills/akinator/scripts/extract_operations.py --write`
<!-- akinator:generated:end -->

## Manual steps the tree cannot show

The tree shows everything a developer needs; nothing an installer needs beyond what is below.

- Users: install **ClawAI Coding Agent** from the VS Code Marketplace (VS Code 1.106 or newer) or install the `.vsix` from the GitHub Release, then sign in through the browser. Docker is optional, for sandboxed commands ([README](../../../README.md), "Quick start").
- Developers: `npm ci --ignore-scripts` (plain `npm ci` fails on Windows with Node 24), `npm run prepare` once per clone for the git hooks, then `npm run check`. The editor lanes run in Linux under xvfb: use `npm run test:host:container` on a developer machine ([setup-a-fresh-worktree](../../../skills/setup-a-fresh-worktree/SKILL.md), [TESTING](../../TESTING.md)).
- Browser tool: `npx playwright-core install chromium` ([playwright-core](../libraries/playwright-core.md)).
- Uninstall: remove the extension in VS Code; its secrets and state stay in VS Code's own storage until cleared (names in [environment variables](environment-variables.md)).

Whether the Marketplace listing or the VSIX has any install step the owner keeps outside the repository: _Unknown - ask the owner and record the answer._

Review when: `engines` in `package.json`, the README quick start or the hooks installer changes.
Last verified: 2026-12-24 against version 1.148.0.
