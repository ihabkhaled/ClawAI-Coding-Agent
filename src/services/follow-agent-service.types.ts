import type { ExtensionState } from '../core/extension-state';
import type * as vscode from 'vscode';

export interface FollowAgentPorts {
  readonly state: Pick<ExtensionState, 'snapshot' | 'subscribe'>;
  /** The user's own setting. */
  readonly enabled: () => boolean;
  /** The folder a root key stands for; throws for an unknown one. */
  readonly rootUri: (rootKey: string) => vscode.Uri;
  readonly log: (message: string) => void;
}
