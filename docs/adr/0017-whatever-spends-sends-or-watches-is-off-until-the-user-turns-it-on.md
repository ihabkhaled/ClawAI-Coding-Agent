# 0017. Whatever spends, sends or watches is off until the user turns it on

Status: accepted, 2026-12-23 (1.147.0). File and media creation are on by default since 1.178.0
([ADR 0026](0026-web-research-and-creation-tools-are-on-by-default.md), the owner's choice of 2026-12-29); the rest stands.

Requested by the owner, who asked on 2026-12-23 for the backlog to be finished in one batch
([change record](../changes/2026-12-23-bulk-feature-release.md)).

## Why

- **Business:** a helper that spends the user's plan allowance, sends their code to another provider or acts without
  them looking must never start by itself ([reviewed auto mode](../wiki/features/reviewed-auto-mode.md) says each review
  uses the user's own plan allowance; [CI watch](../wiki/features/ci-watch.md) says what it costs and sends before it is turned on).
- **Product:** every such helper says what it costs and what it sends before the user turns it on, and shows its cost class first.
- **Technical:** an off-by-default switch that a repository could flip is not a default. The switches are read from user
  settings only ([ADR 0016](0016-a-repository-can-only-narrow-what-the-agent-may-do.md)).

## Decisions

1. **Off until turned on, with a confirmation that names the cost and the recipient:** reviewed auto mode, second-opinion
   models (each provider approved before any code goes to it), CI watch, pull request review, inline completion, suggested
   next message, ask from a code comment, follow the agent, keep the computer awake, file and media creation, failure
   reports, the read-only SSH and contract tools, and the command sandbox (offered once on Linux and macOS; nothing turns
   on by itself).
2. **For reviewed auto mode the setting alone starts nothing:** the confirmation is stored outside the settings, and
   deletes, pushes, protected files and anything unclear still come to the user.
3. **Daily limits are settings** the user can change (reviewed auto mode questions, automatic pull request reviews,
   suggested next messages).
4. **A blocking hook that crashes or times out refuses the action** instead of letting it through. The sources record
   this decision without a separate reason. _Unknown - ask the owner and record the answer._
5. **Zero data retention is editor-only and also refuses file and media creation.** The command line and the SDK do not have it.

## Consequences

- Nothing in this list changes behavior for a user who does nothing. New users see fewer surprises and fewer features.
- **One exception, by the owner (2026-12-26, 1.161.0):** desktop control is on by default in the user's settings. It still starts nothing by itself: an admin's server setting is off by default, and it asks before the container starts, before pictures go to a provider and before every operation ([ADR 0010](0010-desktop-computer-use.md)).
- Tests: `tests/unit/auto-review.test.ts`, `tests/unit/ci-watch.test.ts`, `tests/unit/model-team-feature.test.ts`,
  `tests/unit/pull-request-review-feature.test.ts`, `tests/unit/contributed-commands.test.ts`.
