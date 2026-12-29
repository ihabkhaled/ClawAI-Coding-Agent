import type { VscodeFileTransactionAdapter } from '../infrastructure/vscode-file-transaction-adapter';
import type { ContainerEngineService } from './container-engine-service';
import type { ProcessSupervisorService } from './process-supervisor-service';
import type { ServerReadinessService } from './server-readiness-service';
import type * as vscode from 'vscode';

export interface DevelopmentServiceParts {
  readonly processes: ProcessSupervisorService;
  readonly containers: ContainerEngineService;
  readonly files: VscodeFileTransactionAdapter;
  readonly readiness: ServerReadinessService;
  readonly workspaceState: vscode.Memento;
  readonly accountId: () => string;
  readonly folderKey: () => string;
}
