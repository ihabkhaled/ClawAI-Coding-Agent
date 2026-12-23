import type { PanelCommand } from './panel-commands.types';

/**
 * Everything the panel can be told to do from the keyboard.
 *
 * Commands that change what the agent is allowed to do are left out on purpose.
 */
export const PANEL_COMMANDS: readonly PanelCommand[] = [
  { name: 'clear', command: 'clawAI.openChat' },
  { name: 'compact', command: 'clawAI.compactConversation' },
  { name: 'connect', command: 'clawAI.connect' },
  { name: 'export', command: 'clawAI.exportTranscript' },
  { name: 'model', command: 'clawAI.selectModel' },
  { name: 'plan', command: 'clawAI.generatePlan' },
  { name: 'review', command: 'clawAI.reviewMyChanges' },
  { name: 'today', command: 'clawAI.showDailyReport', argument: 'today' },
  { name: 'undo', command: 'clawAI.undoLastEdit' },
  { name: 'usage', command: 'clawAI.showUsage' },
];

export const PANEL_COMMAND_NAMES: readonly string[] = PANEL_COMMANDS.map(({ name }) => name);
