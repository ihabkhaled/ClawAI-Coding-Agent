# Bypass permissions still asks before destructive, administrator and production actions

Owner decision, 30 December 2026.

## Before

Bypass permissions asked nothing except before paid media and desktop actions. It also answered the second question a
tool asks, including a database write and an administrator elevation. Deleting, raising administrator rights and
changing production data therefore happened with no card at all, and the policy rail never reached Bypass.

## After

- Bypass permissions still asks before a destructive action (such as deleting), an administrator elevation and a
  production action, including a production database write. That question goes to the person.
- What it did not ask about before is unchanged: commands, edits (protected files, external output folders and changes
  after web text included) and tools still run without asking, and Bypass still answers the second question for a
  commit, a pull request, a browser origin and a changed Git hook.
- Paid media and every desktop action still ask, as before.
- A workspace or folder setting still cannot switch Bypass on, and an organization ceiling still rules it out.

Amended on 2026-12-31: commands that read as destructive or administrator now ask too
([record](2026-12-31-bypass-delete-older-path.md)).

## Why

- Business and product: the owner wants a mode that does the work without stopping, but not one that deletes or
  changes production without a person seeing it.
- Technical: the rail in `src/core/policy-v2.ts` now applies to `BYPASS_PERMISSIONS`, and
  `src/core/bypass-permissions.ts` never auto-answers an R4 card (an administrator elevation or a production database
  write).

- The Turn on strip no longer says deletes run unasked; it says pushes run and deletes, administrator and production
  actions still ask.
- The mode menu now reads "Asks only before risky or paid actions. Dangerous."
- As in the other modes, one of these actions is refused, not asked, while the VS Code window does not have focus.

## Tests

Unit: `tests/unit/owner-web-and-media-answers.test.ts` and `tests/unit/permission-modes-behaviour.test.ts` cover the
new questions. Gate results for the release: [QA record](../qa/2026-12-30-four-fixes.md). Released in 1.184.0.
