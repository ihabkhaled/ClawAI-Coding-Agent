import type { ChatExtra } from '../chat-extras.types';

/**
 * The list of separate changes inside the file approval.
 *
 * Drawn with the other extras and moved into the approval dialog by its script,
 * because the dialog is modal and covers everything behind it. Every button
 * starts hidden so the dialog's focus loop skips it while there is no list.
 */
export const hunkReviewExtra: ChatExtra = {
  id: 'hunk-review',
  markup: (
    translated,
  ) => `<section id="hunkReview" class="hunk-review" aria-labelledby="hunkReviewTitle" data-accept="${translated('Accept')}" data-reject="${translated('Reject')}" data-truncated="${translated('More lines are in the full diff.')}" hidden>
      <div class="hunk-review-heading">
        <strong id="hunkReviewTitle">${translated('Choose the changes to keep')}</strong>
        <span id="hunkReviewSummary" role="status" aria-live="polite"></span>
      </div>
      <p id="hunkReviewHint" class="hunk-review-hint">${translated('Approve writes only the changes you accept. Rejected places keep their current text.')}</p>
      <div class="hunk-review-all">
        <button id="hunkReviewAcceptAll" class="quiet-button" type="button" hidden>${translated('Accept all')}</button>
        <button id="hunkReviewRejectAll" class="quiet-button" type="button" hidden>${translated('Reject all')}</button>
      </div>
      <ul id="hunkReviewList" class="hunk-review-list" aria-labelledby="hunkReviewTitle"></ul>
    </section>`,
  payload: (snapshot) => {
    const kind = snapshot.approvalRequest?.kind;
    // A protected file in the edit is still a file change: the list of separate changes shows there too.
    const active =
      kind === 'finalDiff' ||
      kind === 'deleteFinalDiff' ||
      kind === 'sessionlessFinalDiff' ||
      kind === 'externalFinalDiff' ||
      kind === 'protectedFinalDiff' ||
      kind === 'webTextFinalDiff' ||
      snapshot.approvalRequest?.reviewable === true;
    return { type: 'approval', active };
  },
};
