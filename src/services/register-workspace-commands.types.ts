import type { ExtensionState } from '../core/extension-state';
import type { AgentCoordinator } from './agent-coordinator';
import type { ConfigurationService } from './configuration-service';
import type { NewWindowDependencies } from './open-in-new-window.types';
import type { ThreadGroupStore } from './thread-group-store';
import type * as vscode from 'vscode';

/** What `registerWorkspaceCommands` needs from `activate`. */
export interface WorkspaceCommandDependencies {
  readonly state: ExtensionState;
  readonly threadGroups: Pick<ThreadGroupStore, 'read' | 'write'>;
  readonly historyTree: { refresh(): void };
  readonly newWindowParts: NewWindowDependencies;
  readonly connectionConfiguration: Pick<
    ConfigurationService,
    'selectRoutingMode' | 'selectSpeedMode' | 'read'
  >;
  readonly workspaceState: vscode.Memento;
  readonly coordinator: Pick<AgentCoordinator, 'runAgent' | 'cancel'>;
}
