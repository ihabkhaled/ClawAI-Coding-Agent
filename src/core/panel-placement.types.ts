import type { SIDE_BAR_CONTAINER_IDS } from './panel-placement.constants';

/** Which side bar the chat view lives in. */
export type SideBarPlacement = keyof typeof SIDE_BAR_CONTAINER_IDS;

/** The argument `vscode.moveViews` takes. */
export interface ChatViewMove {
  readonly viewIds: readonly string[];
  readonly destinationId: string;
}
