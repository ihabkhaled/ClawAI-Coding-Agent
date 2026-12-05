import {
  DatabaseToolExecutor,
  databaseToolDefinition,
} from '../infrastructure/database-tool-executor';

import { DatabaseProfileVault } from './database-profile-vault';
import {
  DatabaseWorkbenchService,
  DocumentCliDatabaseAdapter,
  SqlCliDatabaseAdapter,
} from './database-workbench-service';
import { databaseWriteApproval } from './runtime-studio-approvals';

import type { ApprovalBroker } from '../core/approval-broker';
import type { VscodeFileTransactionAdapter } from '../infrastructure/vscode-file-transaction-adapter';
import type { RuntimeToolRegistration } from './runtime-tool-router';
import type * as vscode from 'vscode';

/** The database tool: saved profiles, the CLI adapters and the write approval. */
export function databaseToolRegistration(
  context: vscode.ExtensionContext,
  files: VscodeFileTransactionAdapter,
  approvals: ApprovalBroker,
): RuntimeToolRegistration {
  const profiles = new DatabaseProfileVault(context.secrets, context.workspaceState);
  const databases = new DatabaseWorkbenchService(
    profiles,
    [new SqlCliDatabaseAdapter(), new DocumentCliDatabaseAdapter()],
    {
      productionWritesEnabled: () => false,
      approveWrite: databaseWriteApproval(approvals),
    },
  );
  return {
    definition: databaseToolDefinition,
    executor: new DatabaseToolExecutor(profiles, databases, files),
  };
}
