import { chatViewMove } from '../core/panel-placement';
import {
  FOCUS_CHAT_VIEW_COMMAND,
  MOVE_FOCUSED_VIEW_COMMAND,
  MOVE_VIEWS_COMMAND,
} from '../core/panel-placement.constants';

import type { SideBarPlacement } from '../core/panel-placement.types';
import type {
  ChatViewMoveOutcome,
  ChatViewPlacementPorts,
} from './chat-view-placement-command.types';

/**
 * Puts the chat view in the Primary or the Secondary Side Bar.
 *
 * VS Code remembers a moved view itself and restores it on the next start, so
 * nothing is stored here: a copy would only drift from the truth the first time
 * someone drags the view by hand. The editor-tab column memory is a different
 * thing and stays in `panel-placement.ts`.
 *
 * `vscode.moveViews` is a workbench command, not part of the extension API, so
 * a later VS Code may rename it. A rejection therefore falls back to what this
 * command did before the Secondary Side Bar could be contributed: focus the
 * view and open VS Code's own "Move View" picker.
 */
export async function moveChatViewToSideBar(
  placement: SideBarPlacement,
  ports: ChatViewPlacementPorts,
): Promise<ChatViewMoveOutcome> {
  try {
    await ports.execute(MOVE_VIEWS_COMMAND, chatViewMove(placement));
    return 'moved';
  } catch {
    await ports.execute(FOCUS_CHAT_VIEW_COMMAND);
    await ports.execute(MOVE_FOCUSED_VIEW_COMMAND);
    return 'picker';
  }
}
