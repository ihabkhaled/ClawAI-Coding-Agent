import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: {},
  workspace: {},
  commands: {},
}));

import { SpecAgent } from '../../src/services/spec-agent';

import type { FeatureHost } from '../../src/services/feature-host.types';

const KEY = { folderKey: 'folder', name: 'login' };

function harness(active: readonly { kind: string }[]) {
  const modes = { agentMode: 'AUTO', permissionMode: 'AUTO_EDIT' };
  const selectAgentMode = vi.fn(async () => undefined);
  const selectPermissionMode = vi.fn(async () => true);
  const host = {
    configuration: { read: () => ({ ...modes }) },
    coordinator: { sessionControls: { selectAgentMode, selectPermissionMode } },
    state: { snapshot: { generationQueue: { active, pending: [], capacity: 2 } } },
  } as unknown as FeatureHost;
  return { agent: new SpecAgent(host, vi.fn()), selectAgentMode, selectPermissionMode };
}

describe('drafting a spec', () => {
  it('waits for a run that is editing, instead of closing its tools in every chat', async () => {
    const { agent, selectAgentMode, selectPermissionMode } = harness([{ kind: 'agent' }]);

    await expect(agent.draft(KEY, 'requirements', new AbortController().signal)).resolves.toEqual({
      kind: 'busy',
    });

    expect(selectPermissionMode).not.toHaveBeenCalled();
    expect(selectAgentMode).not.toHaveBeenCalled();
  });
});
