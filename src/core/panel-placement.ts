import {
  CHAT_VIEW_ID,
  CONTRIBUTED_CONTAINER_PREFIX,
  SIDE_BAR_CONTAINER_IDS,
} from './panel-placement.constants';

import type { ChatViewMove, SideBarPlacement } from './panel-placement.types';

/**
 * The editor column a new chat tab should open in.
 *
 * Someone who parked their chat in a side group wants the next one there too,
 * not in whichever group happens to be active. The remembered column is used
 * only while that group still exists: a column closed since is not a place a
 * tab can open, and asking for it would make VS Code split a new one.
 */
export function resolvePlacementColumn(
  remembered: number | undefined,
  openColumns: readonly number[],
): number | undefined {
  if (remembered === undefined || !Number.isInteger(remembered) || remembered < 1) {
    return undefined;
  }
  return openColumns.includes(remembered) ? remembered : undefined;
}

/** Keeps only a column number that could have been written by this extension. */
export function sanitizeRememberedColumn(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 9
    ? value
    : undefined;
}

/**
 * What to ask VS Code to move so the chat view lands in a side bar.
 *
 * Only the chat view moves. The other views stay in the Activity Bar, so the
 * conversation can sit on the right while the trees stay where they are.
 */
export function chatViewMove(placement: SideBarPlacement): ChatViewMove {
  return {
    viewIds: [CHAT_VIEW_ID],
    destinationId: `${CONTRIBUTED_CONTAINER_PREFIX}${SIDE_BAR_CONTAINER_IDS[placement]}`,
  };
}
