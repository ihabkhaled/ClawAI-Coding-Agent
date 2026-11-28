/** What moving the chat view needs to reach. */
export interface ChatViewPlacementPorts {
  /** Runs a VS Code command by id; rejects when the command is missing or fails. */
  readonly execute: (command: string, ...args: readonly unknown[]) => PromiseLike<unknown>;
}

/**
 * How the chat view was moved.
 *
 * `moved` means VS Code did it. `picker` means the direct move was refused and
 * VS Code's own "Move View" picker was opened instead, so the person chooses.
 */
export type ChatViewMoveOutcome = 'moved' | 'picker';
