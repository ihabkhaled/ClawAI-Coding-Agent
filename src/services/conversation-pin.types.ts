import type { FeatureHost } from './feature-host.types';
import type * as vscode from 'vscode';

export type ConversationPinHost = Pick<FeatureHost, 'backend' | 'state'>;

export interface ConversationPinPick extends vscode.QuickPickItem {
  readonly threadId: string;
  readonly pinned: boolean;
}
