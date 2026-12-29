import { redactText } from '../../core/redaction';

import type { ChatExtra } from '../chat-extras.types';

/**
 * The agent's task list (`workspace.planning set-tasks`) as a live checklist in
 * the running answer. Titles are model text: redacted here, drawn as text there.
 * Notes are not sent.
 */
export const planChecklistExtra: ChatExtra = {
  id: 'plan-checklist',
  markup: (translated) =>
    [
      '<div id="planChecklistLabels" hidden',
      ` data-title="${translated('Plan · {0} of {1}')}"`,
      ` data-done="${translated('Done')}"`,
      ` data-in-progress="${translated('In progress')}"`,
      ` data-pending="${translated('Pending')}"`,
      ` data-blocked="${translated('Blocked')}"`,
      '></div>',
    ].join(''),
  payload: (snapshot) => ({
    requestId: snapshot.tasksRequestId,
    tasks: snapshot.tasks.map(({ title, status }) => ({ title: redactText(title), status })),
  }),
};
