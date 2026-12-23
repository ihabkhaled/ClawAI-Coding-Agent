# Comment on a plan before it runs

> Read the plan as a document, comment on its lines or change them, and let nothing run until you approve it.

## Why

- Business: a wrong plan is the cheapest mistake to fix. Fixing it before the run saves the user's credit and trust.
- Product: item 6 of the [feature backlog](../../plans/2026-12-05-feature-backlog.md). A chat reply is a poor place to
  say "change step 3"; a comment on line 3 is exact.
- Technical: the first version (2026-12-05) had no caller and expected a structured plan that Plan mode never
  produces. Plan mode answers in Markdown, so the review now works on that text.

## Before and after

- Before: the plan was an answer in the chat. The Agent selector's Plan only told the model to stay read-only in a
  Runtime V2 run; the tool policy did not enforce it.
- After: **Open the Plan to Comment and Approve** (`clawAI.openPlanForComments`) opens the newest answer of the current conversation as a read-only document and
  switches the approval mode to Plan, which the tool policy enforces on every call.

## How it works

1. **Open**: **Open the Plan to Comment and Approve** (`clawAI.openPlanForComments`), from the palette or the chat tab's title bar
   (the title-bar button shows only when the Agent setting `clawAI.agentMode` is `PLAN`, in a trusted workspace).
2. **Comment**: the "+" beside a line (**Add Plan Comment**, `clawAI.addPlanComment`; **Delete Plan Comments**, `clawAI.deletePlanComment`).
   **Edit**: **Edit Plan Line** (`clawAI.editPlanLine`) changes the line under the cursor, from the editor menu of the plan document.
3. **Send comments**: **Send Plan Comments** (`clawAI.sendPlanComments`). The comments go back to the same conversation as the user's own words. The plan is quoted in a
   marked block as data. The new answer replaces the document. It is not approved.
4. **Approve**: **Approve Plan and Start** (`clawAI.approvePlan`). A modal confirms. The approval mode the user had comes back, and the approved text is sent to be done.
5. **Edit after approval**: the approval is removed, Plan mode returns and the running work is stopped. Changing the line
   back does not restore the approval.

Code: `src/core/plan-comment.ts` (rules and prompts), `src/services/plan-comment-service.ts` (the steps),
`src/services/plan-execution-lock.ts` (modes), `src/services/plan-conversation.ts`,
`src/infrastructure/plan-document-adapter.ts`, `src/services/features/plan-comments-feature.ts`.
Tests: `tests/unit/plan-comment.test.ts`, `tests/unit/plan-comment-service.test.ts`, `tests/unit/plan-comments-feature.test.ts`,
`tests/unit/plan-execution-lock.test.ts`. The commands have no setting of their own.

Limits (`src/core/plan-comment.constants.ts`): 50,000 characters and 3,000 lines a plan, 4,000 characters a line; 50 comments of
at most 4,000 characters each and 20,000 comment characters a round. They keep the request under the backend's 100,000 characters.

## How it fails

- Plan mode cannot be switched on: nothing opens and nothing is sent.
- The model returns no new answer: the comments stay.
- The earlier mode cannot come back (organization ceiling, or an autonomous mode not confirmed): the work does not start.
- The run cannot start: the approval is dropped and Plan mode returns.
- Comments not sent: approval is refused until they are sent or deleted.
- After a window reload the review is gone and the approval mode stays Plan. Open the plan again, or choose a mode.

## Security

- The approval is bound to a hash of the exact text on screen. Invisible characters are shown as markers first.
- The plan's block has a random name for each request, so plan text cannot close it and pose as the user's words.
- The mode change uses the same service as the mode selector: an organization ceiling and the autonomous confirmation
  still apply. A mode the user picks during the review is kept, never widened.
- Nothing works in an untrusted workspace. Signing in to another account drops the review.
- The user can still choose another approval mode by hand during a review. That is their decision and it unlocks the agent.

## Not verified

- The unit tests were not run again for this review (docs only).
- Not tried in a real VS Code window: the comment boxes, title bar buttons and a live model's revision.

## Review when

- A plan command or a limit in `src/core/plan-comment.constants.ts` is added, renamed or changed.
- The approval modes or the Plan mode rules in `src/services/plan-execution-lock.ts` change.

Last verified: 2026-12-24 against version 1.148.0.
