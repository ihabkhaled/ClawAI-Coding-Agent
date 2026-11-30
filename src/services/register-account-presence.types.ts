import type { BackendClient } from '../backend/backend-client';
import type { ExtensionState } from '../core/extension-state';
import type { OutputLogger } from '../infrastructure/output-logger';
import type * as vscode from 'vscode';

export interface AccountPresenceDependencies {
  readonly context: vscode.ExtensionContext;
  readonly state: ExtensionState;
  /** Its client is read per call: it is replaced on sign-in and endpoint changes. */
  readonly coordinator: { readonly currentBackend: () => BackendClient };
  readonly logger: OutputLogger;
}
