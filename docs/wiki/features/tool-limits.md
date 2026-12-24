# Tool limits

## What

Search, read, list and command tools stop at fixed limits (how long, how many files, how big). Now you can change them in your own settings as `clawAI.limits.<name>`. The defaults are the old numbers, so nothing changes until you change a limit.

## Why

A big repository needs a longer search; a slow laptop needs a shorter one. One table (`src/core/tool-limits*`) holds every number, with a default and an allowed range, so the editor and the command line read the same values.

## The limits

| Setting (`clawAI.limits.`) | Default | Range         |
| -------------------------- | ------- | ------------- |
| `searchTimeoutSeconds`     | 20      | 5 to 120      |
| `searchMaxFiles`           | 5000    | 100 to 50000  |
| `searchMaxMegabytes`       | 32      | 1 to 256      |
| `searchMaxMatches`         | 100     | 10 to 1000    |
| `searchMaxFileKilobytes`   | 1024    | 64 to 16384   |
| `readMaxMegabytes`         | 5       | 1 to 50       |
| `listMaxEntries`           | 400     | 50 to 5000    |
| `globMaxResults`           | 500     | 50 to 5000    |
| `commandTimeoutSeconds`    | 120     | 10 to 1800    |
| `commandMaxTimeoutSeconds` | 1800    | 60 to 7200    |
| `commandOutputChars`       | 24000   | 4000 to 48000 |

## Before and after

Before, a search always stopped after 20 seconds and said "20 seconds". Now it stops at your limit and the message shows your number. A changed setting applies to the next call, no restart.

## How it fails

A missing, non-whole, text or out-of-range value falls back to the default (never to the nearest edge, never an error). If the default command time is above the maximum, it is lowered to the maximum.

## Security

Only your own user settings count. A repository's `settings.json` in its `.vscode` folder cannot raise a limit, and the settings are marked restricted for untrusted workspaces.

## Command line and SDK

The command line and the SDK use the same keys, but they are separate from the editor settings: they never read `clawAI.limits.*` and never read environment variables.

- Command line: `--limit searchMaxMatches=200`, repeatable, the last value for a key wins. An unknown key, a value that is not a whole number or one outside its range stops the run before any request (exit 2) and names the allowed range.
- SDK: `createAgent({ toolLimits: resolveToolLimits({ searchMaxMatches: 200 }) })`, or `toolLimits` in the third argument of `workspaceToolkit`. Sub-agents inherit it.
- The search walk differs on purpose: the command line and SDK default is 8 seconds, the editor's is 20. With no limits given, the SDK is exactly as before. Given limits keep 8 seconds unless `searchTimeoutSeconds` is set (from the command line; `resolveToolLimits` itself says 20).
- `searchMaxFiles` and `searchMaxMegabytes` are editor-only; the command line refuses them. Details and the full table: HEADLESS.md, "Tool limits".

## Not verified

The editor search is wired and tested with fake time. The editor read, list and glob tools still use their protocol limits, and the command tool's own numbers differ from these, so they are not wired in the editor yet. The SDK and command line use the table through `--limit` and `toolLimits`, tested with real files and a real sleeping command in a temp folder; the tool descriptions the model reads still quote the old numbers. Nothing was tried against a real model.
