import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { describeRuntimeTarget } from '../../src/infrastructure/vscode-runtime-target-adapter';
import { ExecutionTargetRegistry } from '../../src/services/execution-target-registry';
import { buildRuntimeTargetRouter } from '../../src/services/runtime-studio-helpers';
import { vscodeRuntimeExecutionDependencies } from '../../src/services/vscode-runtime-execution';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const TOOL = 'workspace.files';

const TARGET = describeRuntimeTarget({
  architecture: 'x64',
  extensionKind: 'workspace',
  extensionVersion: '1.153.0',
  platform: 'linux',
  remoteName: undefined,
  shell: '/bin/sh',
  uiKind: 'desktop',
  vscodeVersion: '1.110.0',
  workspaceFolders: [{ name: 'ws', scheme: 'file', uri: 'file:///tmp/ws' }],
  workspaceTrusted: true,
  prerequisites: {
    browser: false,
    container: false,
    database: false,
    elevation: false,
    git: true,
    process: true,
  },
});

function manifest(capabilities: readonly string[]) {
  return { targets: [{ ...TARGET, id: 'target:workspace', capabilities, online: true }] };
}

/** The window's studio as far as epochs go: the real router builder and registry. */
function studio() {
  const targets = new ExecutionTargetRegistry({
    cancelTarget: async () => undefined,
    cleanupOwnedProcesses: async () => undefined,
  });
  const execute = vi.fn(async () => ({ structured: {} }));
  let manifestHash: string | undefined;
  const host = {
    epochs: { account: 0, workspace: 0, target: 0, policy: 0 },
    router: { definitions: () => [] },
    externalOutputs: { snapshot: () => [] },
    workspaceScope: { selectedFolderPath: () => undefined },
    routeTargets(next: never) {
      const built = buildRuntimeTargetRouter({
        manifest: next,
        targets,
        router: { execute } as never,
        currentManifestHash: manifestHash,
        currentTargetEpoch: host.epochs.target,
      });
      manifestHash = built.manifestHash;
      host.epochs = { ...host.epochs, target: built.targetEpoch };
      return built.router;
    },
  };
  /** Starts a run the way `executeRuntimeStudio` does: epochs first, then the router. */
  const start = (capabilities: readonly string[]) => {
    const next = manifest(capabilities);
    const dependencies = vscodeRuntimeExecutionDependencies(
      host as never,
      {
        prompt: 'write a file',
        threadId: 'thread:1',
        requestId: '5b1d0f0e-6b0a-4a1e-9c1a-2f3d4e5a6b7c',
        signal: new AbortController().signal,
        onEvent: () => undefined,
      },
      next as never,
    );
    const { epochs } = dependencies;
    const router = dependencies.targetRouter(next as never);
    return () =>
      router.execute({ targetId: 'target:workspace', toolName: TOOL, epochs } as ToolInvocation);
  };
  return { start, execute };
}

describe('target approval epoch of a run', () => {
  it('runs tools in the first run after the user widened the permissions', async () => {
    const { start, execute } = studio();
    await start([TOOL])();
    await start([TOOL, 'http.request'])();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('runs tools in the first run after the user tightened the permissions', async () => {
    const { start, execute } = studio();
    await start([TOOL, 'http.request'])();
    await start([TOOL])();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('still refuses a call approved before the permissions were tightened', async () => {
    const { start, execute } = studio();
    const before = start([TOOL, 'http.request']);
    start([TOOL]);
    await expect(before()).rejects.toThrow('Execution target approval epoch is stale');
    expect(execute).not.toHaveBeenCalled();
  });
});
