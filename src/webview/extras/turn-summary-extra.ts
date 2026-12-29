import type { ChatExtra } from '../chat-extras.types';

/** "Worked for" in the answer footer and the changed-files box under it. */
export const turnSummaryExtra: ChatExtra = {
  id: 'turn-summary',
  markup: (translated) =>
    [
      '<div id="turnSummaryLabels" hidden',
      ` data-worked="${translated('Worked for {0}')}"`,
      ` data-seconds="${translated('{0}s')}"`,
      ` data-minutes="${translated('{0}m {1}s')}"`,
      ` data-hours="${translated('{0}h {1}m')}"`,
      ` data-one-file="${translated('1 file changed')}"`,
      ` data-files="${translated('{0} files changed')}"`,
      ` data-review="${translated('Review')}"`,
      ` data-undo="${translated('Undo changes…')}"`,
      '></div>',
    ].join(''),
};
