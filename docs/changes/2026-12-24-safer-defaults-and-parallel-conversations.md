# 2026-12-24: safer defaults and several conversations at once (1.150.0)

**What:** the command sandbox is on by default, the private-files setting holds in every way of running the agent, several conversations can run
in one window, limits are settings, the database tool is connected, and up to 20 files change in one all-or-nothing step.

**Why:** the owner asked on 2026-12-24 for the open items of the coding agent to be fixed and tested, and decided the defaults: sandbox on,
inline Tab completion and desktop control off until they are tested live, and cloud sessions, repository triggers, self-hosted runners, cost
reporting and the mobile, JetBrains and desktop apps in a later phase.

**Before:** the sandbox had to be turned on; the command line ignored the private-files setting; a second conversation waited for the first;
limits were fixed numbers in the code; the database tool existed but nothing registered it.

**Found while combining, and fixed:** a helper agent runs under its own id, so it would have been refused files its own conversation had just
edited, and its approvals were not recorded with that conversation. `runtime-studio-runs.ts` now links a helper to its owner.

**Verified:** all unit tests, the build and the panel tests in a hidden browser; the editor lanes run in a Linux container before publishing.
Seven command-line scenarios and fifteen desktop-control checks ran for real in containers.

**Not covered:** paid models (a fake backend stands in), macOS, and Windows sandboxing without Docker.
