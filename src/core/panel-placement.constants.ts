/** The chat view, the one thing that moves between the two side bars. */
export const CHAT_VIEW_ID = 'clawAI.chat';

/**
 * How VS Code names a container an extension contributes: its manifest `id`
 * behind this prefix (`viewsExtensionPoint.ts`, VS Code 1.106).
 */
export const CONTRIBUTED_CONTAINER_PREFIX = 'workbench.view.extension.';

/**
 * The manifest ids of the two containers the chat view can live in: the Activity
 * Bar one (`viewsContainers.activitybar`) and the one in the Secondary Side Bar
 * (`viewsContainers.secondarySidebar`, new in VS Code 1.106). The manifest test
 * keeps these equal to `package.json`.
 */
export const SIDE_BAR_CONTAINER_IDS = {
  primary: 'clawAI',
  secondary: 'clawAISecondary',
} as const;

/** The workbench command that moves views between containers. */
export const MOVE_VIEWS_COMMAND = 'vscode.moveViews';

/** The picker VS Code shows when it must be asked where a focused view goes. */
export const MOVE_FOCUSED_VIEW_COMMAND = 'workbench.action.moveFocusedView';

/** Focuses the chat view, which the picker needs before it can move it. */
export const FOCUS_CHAT_VIEW_COMMAND = 'clawAI.chat.focus';
