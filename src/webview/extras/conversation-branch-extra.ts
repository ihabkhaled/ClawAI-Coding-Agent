import type { ChatExtra } from '../chat-extras.types';

/** "Branch from here" on a saved answer, and the links between a branch and its original. */
export const conversationBranchExtra: ChatExtra = {
  id: 'conversation-branch',
  markup: (translated) =>
    [
      `<nav id="conversationBranch" class="conversation-branch" aria-label="${translated('Conversation links')}"`,
      ` data-branch="${translated('Branch from here')}"`,
      ` data-branch-hint="${translated('Start a new conversation with everything up to this answer. The original stays as it is. It counts as one new chat in your plan.')}"`,
      ` data-parent="${translated('Branched from')}"`,
      ` data-parent-deleted="${translated('The original conversation was deleted.')}"`,
      ` data-branches="${translated('Branches')}" hidden></nav>`,
    ].join(''),
};
