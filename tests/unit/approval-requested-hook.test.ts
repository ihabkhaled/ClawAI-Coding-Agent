import { beforeEach, describe, expect, it, vi } from 'vitest';

const showWarningMessage = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('vscode', () => ({
  l10n: { t: (message: string, ...values: string[]) => message.replace('{0}', values[0] ?? '') },
  window: { showWarningMessage },
}));
vi.mock('../../src/infrastructure/browser-tool-executor', () => ({
  browserToolDefinition: { name: 'browser' },
}));

import { studioApprovalPorts } from '../../src/services/runtime-studio-helpers';

import type { ApprovalBroker } from '../../src/core/approval-broker';
import type { HookDecision } from '../../src/core/lifecycle-hook.types';
import type { PolicyRequest } from '../../src/core/policy-v2';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

const policyRequest: PolicyRequest = {
  runId: 'run-1',
  invocationHash: `sha256:${'a'.repeat(64)}`,
  mode: 'ASK',
  risk: 'R2',
  effect: 'local-mutation',
  scope: {
    accountId: 'user-1',
    backendOrigin: 'https://claw.example',
    workspaceId: 'workspace-1',
    targetId: 'target:workspace',
    root: '/repo',
  },
  workspaceTrusted: true,
  userPresent: true,
  reversible: false,
  subject: {
    tool: 'workspace.command',
    operation: 'execute',
    paths: [],
    command: 'npm run private-task',
    domains: [],
  },
};

function harness(decision: HookDecision, answer = true) {
  const emit = vi.fn(async () => decision);
  const request = vi.fn(async () => answer);
  const onApproval = vi.fn();
  const ports = studioApprovalPorts(
    { request } as unknown as ApprovalBroker,
    () => undefined,
    { inputOf: () => ({ onApproval }) as unknown as RuntimeStudioInput, ownerOf: (runId) => runId },
    { emit },
  );
  return { emit, request, onApproval, ports };
}

describe('approval-requested hooks', () => {
  beforeEach(() => {
    showWarningMessage.mockClear();
  });

  it('still asks the user after a hook passes: a hook cannot approve', async () => {
    const { ports, request } = harness({ blocked: false, reason: 'passed' }, false);

    await expect(ports.approve(policyRequest)).resolves.toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('refuses without a card when the hook blocks, and says why', async () => {
    const { ports, request, onApproval } = harness({ blocked: true, reason: 'refused' });

    await expect(ports.approve(policyRequest)).resolves.toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(onApproval).toHaveBeenLastCalledWith('rejected', 'local-mutation', undefined);
    expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('workspace.command'));
  });

  it('tells the hook the tool, never the command', async () => {
    const { ports, emit } = harness({ blocked: false, reason: 'passed' });

    await ports.approve(policyRequest);

    expect(emit).toHaveBeenCalledWith(
      {
        event: 'approval-requested',
        toolName: 'workspace.command',
        effect: 'local-mutation',
        risk: 'R2',
      },
      undefined,
    );
  });

  it('never approves when the hooks cannot be read', async () => {
    const { ports, emit, request } = harness({ blocked: false, reason: 'passed' });
    emit.mockRejectedValueOnce(new Error('settings unavailable'));

    await expect(ports.approve(policyRequest)).rejects.toThrow('settings unavailable');
    expect(request).not.toHaveBeenCalled();
  });
});
