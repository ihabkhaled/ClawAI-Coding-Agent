import * as vscode from 'vscode';

import { mergeSubAgentDefinitions } from '../core/plugin-agents';
import { VscodeFileAgentSource } from '../infrastructure/vscode-file-agent-source';
import { VscodeSubAgentDiagnosticsSink } from '../infrastructure/vscode-sub-agent-diagnostics-sink';
import { VscodeSubAgentWorktreeAdapter } from '../infrastructure/vscode-sub-agent-worktree-adapter';

import { FileAgentCatalogService } from './file-agent-catalog-service';
import { FileLeaseManager } from './file-lease-manager';
import { HookedSubAgentExecutor } from './hooked-sub-agent-executor';
import { parentRunContext } from './run-scoped-context';
import { RuntimeSubAgentExecutor } from './runtime-sub-agent-executor';
import { SubAgentCoordinatorService } from './sub-agent-coordinator-service';
import { SubAgentDefinitionsService } from './sub-agent-definitions-service';
import { SubAgentFindingsObserver } from './sub-agent-findings-observer';
import { parentRoute } from './sub-agent-handover';
import { SubAgentWorktreeService } from './sub-agent-worktree-service';
import { pluginAgents, workspacePluginStore } from './workspace-plugins';

import type { ExtensionState } from '../core/extension-state';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { RuntimeRootRegistry } from '../infrastructure/vscode-sub-agent-worktree-adapter';
import type { FindingsService } from './findings-service';
import type { LifecycleEventPort } from './lifecycle-hook.types';
import type { RuntimeStudioRuns } from './runtime-studio-runs';
import type { RuntimeSubAgentDependencies } from './runtime-sub-agent-executor';

export interface SubAgentAssembly {
  readonly coordinator: SubAgentCoordinatorService;
  readonly worktrees: SubAgentWorktreeService;
  readonly worktreeAdapter: VscodeSubAgentWorktreeAdapter;
}

interface SubAgentAssemblyInput {
  readonly runtime: Omit<RuntimeSubAgentDependencies, 'subAgentPresets' | 'fileAgents'>;
  readonly files: RuntimeRootRegistry;
  readonly globalStorageUri: vscode.Uri;
  readonly selectedFolderKey: () => string;
  readonly epochs: RuntimeSubAgentDependencies['currentEpochs'];
  readonly findings: FindingsService;
  readonly logger: OutputLogger;
  /** The user's hooks, told when each sub-agent starts and ends; a start can be refused. */
  readonly hooks?: LifecycleEventPort;
}

/** What a helper is told of the work that delegates to it, read when it starts. */
export function parentPorts(
  runs: Pick<RuntimeStudioRuns, 'inputOf' | 'newestInput'>,
  state: Pick<ExtensionState, 'snapshot'>,
): Pick<RuntimeSubAgentDependencies, 'parentContext' | 'parentRoute' | 'routerMode'> {
  return {
    routerMode: {
      taken: () => {
        const { protocolSelection } = state.snapshot.runtime;
        return (
          protocolSelection.mode === 'runtime-v2' &&
          protocolSelection.descriptor.startFields?.routingMode === true
        );
      },
      refusal: () =>
        vscode.l10n.t(
          'This sub-agent was not started: your ClawAI server cannot keep your routing mode for it. Update the server, or switch to automatic routing.',
        ),
      unknown: () =>
        vscode.l10n.t(
          'This sub-agent was not started: the routing of this resumed run is not known. Start a new run, or switch to local models only.',
        ),
    },
    parentContext: () =>
      parentRunContext(runs.newestInput()?.prompt ?? '', state.snapshot, state.snapshot.agentRun),
    parentRoute: () => parentRoute(runs.inputOf(), state.snapshot),
  };
}

/** The selected root, or none when no folder is open. */
function selectedRoot(files: RuntimeRootRegistry, key: () => string): vscode.Uri | undefined {
  try {
    return vscode.Uri.file(files.workspaceRootUri(key()).fsPath);
  } catch {
    return undefined;
  }
}

/**
 * Builds the sub-agent lane: executor, worktrees and coordinator.
 *
 * Grouped out of the studio for the reason the tool registrations already were
 * — the studio is a composition root on a 500-line ceiling — and because these
 * five objects are only ever constructed together. The observer is a decorator
 * here rather than a second slot on the coordinator: diagnostics logging and
 * findings collection are two concerns behind one interface.
 */
export function assembleSubAgents(input: SubAgentAssemblyInput): SubAgentAssembly {
  const worktreeAdapter = new VscodeSubAgentWorktreeAdapter(
    input.files,
    vscode.Uri.joinPath(input.globalStorageUri, 'agent-worktrees').fsPath,
    input.selectedFolderKey,
  );
  const worktrees = new SubAgentWorktreeService(worktreeAdapter);
  const subAgentDefinitions = new SubAgentDefinitionsService(
    () => input.files.workspaceRootUri(input.selectedFolderKey()).fsPath,
  );
  const plugins = workspacePluginStore(input.globalStorageUri, () =>
    selectedRoot(input.files, input.selectedFolderKey),
  );
  const fileAgents = new FileAgentCatalogService(
    new VscodeFileAgentSource(() => selectedRoot(input.files, input.selectedFolderKey)),
    () => vscode.workspace.isTrusted,
  );
  const executor = new RuntimeSubAgentExecutor({
    ...input.runtime,
    fileAgents: () => fileAgents.load(),
    // The project's own presets first; enabled plugins add the names left free.
    subAgentPresets: async () =>
      mergeSubAgentDefinitions(await subAgentDefinitions.load(), await pluginAgents(plugins)),
  });
  return {
    worktreeAdapter,
    worktrees,
    coordinator: new SubAgentCoordinatorService(
      input.hooks === undefined ? executor : new HookedSubAgentExecutor(executor, input.hooks),
      new FileLeaseManager(),
      input.epochs,
      new SubAgentFindingsObserver(
        new VscodeSubAgentDiagnosticsSink(input.logger, input.globalStorageUri),
        input.findings,
      ),
      worktrees,
    ),
  };
}
