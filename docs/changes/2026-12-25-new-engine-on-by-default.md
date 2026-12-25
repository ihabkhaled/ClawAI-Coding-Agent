# New chat engine on by default (2026-12-25, 1.153.0)

**Requested by** the owner: move every case to the new engine. Written by an agent (Claude Code).

**Why, business.** Two engines cost twice to keep. **Why, product.** One behaviour everywhere; answers can look into the
open project. **Why, technical.** One protocol, one stream, one policy.

**Before.** `clawAI.chat.useRuntimeV2` was off by default. The side question always used the old engine. Goal mode
counted one micro-dollar per token. A V2 chat that used a connected app did not mark the conversation.

**After.**

- The setting is on by default (`RUNTIME_ENGINE_ON_BY_DEFAULT`); `false` is the way back for one release.
- A server missing a start field keeps those questions on the old engine, with one notice.
- The side question uses the new engine.
- A stored answer built from outside text makes later writes and commands ask. An unreadable history does the same.
- Goal mode counts credit taken. With no reported cost it says unknown, and only turn and time limits stop the goal.
  When no wallet could be read, the token count still holds the spend limit (lead decision).
- Requests to ClawAI carry the client version and refuse redirects.

**Alternatives.** Keep the default off until more live proof (rejected by the owner; the release still waits for one
live round). Guess a price for unpriced tokens in goal mode (rejected: never guess on money). Give sub-agents server web
research (not done: web text must not reach a run that may write).

**Review fixes (2026-12-25).** The history read is paged (an agent run stores two rows per tool call, so one page
marked ordinary conversations). A summary takes the mark with it. The older engine's edits are checked too. An
unreadable history asks for that run only and never marks the thread for good; Stop ends the read. A redirecting
server address says so.

**Limits.** 30 pages of 100 messages; a longer thread counts as holding outside text. An unreadable history at
compaction still carries the summary as suspect, which marks the new conversation. Applying a code block by hand uses
the local mark only. The SDK and command line check a continued thread the same way. A goal that can cost nothing (charging off, or the chosen model included
in the plan) says once that its spend limit does not apply (lead decision, 2026-12-25).

**Tests.** `tests/unit/outside-answer`, `approval-receipt-studio`, `side-question-engine`, `goal-mode-runner`,
`goal-mode-unknown-spend`, `client-version-header`, `sub-agent-parent-thread`, `settings-core-readers`, `runtime-chat`.
Not proven live on this version.
