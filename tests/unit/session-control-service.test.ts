import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string) => message,
  },
  workspace: {
    isTrusted: true,
  },
  window: { showInformationMessage: vi.fn(), showWarningMessage: vi.fn() },
}));

import { SessionControlService } from '../../src/services/session-control-service';

import type { AgentMode } from '../../src/core/agent-mode.types';
import type { RankedPermissionMode } from '../../src/core/organization-permission-floor';
import type { PermissionMode } from '../../src/core/permission-policy.types';

function deferred() {
  let resolve: (() => void) | undefined;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return {
    promise,
    resolve: () => {
      resolve?.();
    },
  };
}

describe('SessionControlService', () => {
  const configuration = {
    agentMode: 'AUTO' as AgentMode,
    permissionMode: 'MANUAL' as PermissionMode,
    read: () => ({
      agentMode: configuration.agentMode,
      permissionMode: configuration.permissionMode,
    }),
    selectAgentMode: vi.fn(),
    outputStyle: () => 'default',
    selectViewDensity: vi.fn(),
    selectEffortMode: vi.fn(),
    selectModelEffort: vi.fn(),
    selectSpeedMode: vi.fn(),
    selectPermissionMode: vi.fn(),
  };
  const patches: unknown[] = [];
  const state = {
    update: (patch: unknown) => {
      patches.push(patch);
    },
    snapshot: {
      organizationPolicy: undefined as
        { minimumPermissionMode: RankedPermissionMode | null } | undefined,
    },
  };

  beforeEach(() => {
    state.snapshot = { organizationPolicy: undefined };
    configuration.agentMode = 'AUTO';
    configuration.permissionMode = 'MANUAL';
    configuration.selectAgentMode.mockReset();
    configuration.selectEffortMode.mockReset();
    configuration.selectModelEffort.mockReset();
    configuration.selectSpeedMode.mockReset();
    configuration.selectPermissionMode.mockReset();
    patches.length = 0;
  });

  it('persists an effort selection before it becomes session-visible', async () => {
    const order: string[] = [];
    configuration.selectEffortMode.mockImplementation(async () => {
      order.push('persisted');
    });
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    await service.selectEffortMode('LOW');

    order.push('published');
    expect(configuration.selectEffortMode).toHaveBeenCalledWith('LOW');
    expect(patches).toEqual([{ effortMode: 'LOW' }]);
    // A state patch published before the write lands would show the user a mode
    // the next run would not actually use.
    expect(order).toEqual(['persisted', 'published']);
  });

  it('persists a speed selection before it becomes session-visible', async () => {
    const order: string[] = [];
    configuration.selectSpeedMode.mockImplementation(async () => {
      order.push('persisted');
    });
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    await service.selectSpeedMode('2X');

    order.push('published');
    expect(configuration.selectSpeedMode).toHaveBeenCalledWith('2X');
    expect(patches).toEqual([{ speedMode: '2X' }]);
    expect(order).toEqual(['persisted', 'published']);
  });

  it('serializes effort selections behind other mode mutations', async () => {
    configuration.selectAgentMode.mockImplementation(async () => undefined);
    configuration.selectEffortMode.mockImplementation(async () => undefined);
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    await Promise.all([service.selectAgentMode('PLAN'), service.selectEffortMode('MAX')]);

    expect(patches).toEqual([{ agentMode: 'PLAN' }, { effortMode: 'MAX' }]);
  });

  it('updates session-visible agent and permission modes after persistence', async () => {
    configuration.selectAgentMode.mockImplementation(async (mode: 'AUTO' | 'PLAN') => {
      configuration.agentMode = mode;
    });
    configuration.selectPermissionMode.mockImplementation(
      async (mode: 'BYPASS_PERMISSIONS' | 'EDIT_AUTOMATICALLY' | 'MANUAL') => {
        configuration.permissionMode = mode;
        return true;
      },
    );
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    await service.selectAgentMode('PLAN');
    await service.selectPermissionMode('EDIT_AUTOMATICALLY');

    expect(patches).toEqual([{ agentMode: 'PLAN' }, { permissionMode: 'EDIT_AUTOMATICALLY' }]);
    expect(service.preparePrompt('Fix the test')).toContain('read-only');
  });

  it('asks for Manual operations and skips routine prompts in approved modes', async () => {
    const approvals = {
      request: vi.fn(async () => true),
    };
    const service = new SessionControlService(state, configuration, approvals);

    await expect(service.authorize('workspaceContext')).resolves.toBe(true);
    expect(approvals.request).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'workspaceContext' }),
    );

    configuration.permissionMode = 'EDIT_AUTOMATICALLY';
    await expect(service.authorize('editGeneration')).resolves.toBe(true);
    expect(approvals.request).toHaveBeenCalledOnce();
  });

  it('forwards a run cancellation signal to an approval request', async () => {
    const approvals = {
      request: vi.fn(async () => true),
    };
    const service = new SessionControlService(state, configuration, approvals);
    const controller = new AbortController();

    await expect(service.authorize('workspaceContext', undefined, controller.signal)).resolves.toBe(
      true,
    );

    expect(approvals.request).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'workspaceContext' }),
      controller.signal,
    );
  });

  it('captures agent and permission policy for a queued request', async () => {
    configuration.agentMode = 'PLAN';
    configuration.permissionMode = 'MANUAL';
    const approvals = {
      request: vi.fn(async () => true),
    };
    const service = new SessionControlService(state, configuration, approvals);
    const requestSession = await service.capture();

    configuration.agentMode = 'AUTO';
    configuration.permissionMode = 'AUTONOMOUS_SCOPED';

    expect(requestSession.isPlanMode()).toBe(true);
    expect(requestSession.preparePrompt('Change a file')).toContain('read-only');
    // The captured Plan agent writes nothing, so nothing is even asked.
    await expect(requestSession.authorize('finalDiff')).resolves.toBe(false);
    expect(approvals.request).not.toHaveBeenCalled();
  });

  it('waits for visible mode selections before capturing an immediate request', async () => {
    configuration.agentMode = 'AUTO';
    configuration.permissionMode = 'AUTONOMOUS_SCOPED';
    const persistence = deferred();
    configuration.selectAgentMode.mockImplementation(async (mode: AgentMode) => {
      await persistence.promise;
      configuration.agentMode = mode;
    });
    configuration.selectPermissionMode.mockImplementation(async (mode: PermissionMode) => {
      configuration.permissionMode = mode;
      return true;
    });
    const approvals = {
      request: vi.fn(async () => true),
    };
    const service = new SessionControlService(state, configuration, approvals);

    const agentSelection = service.selectAgentMode('PLAN');
    const permissionSelection = service.selectPermissionMode('MANUAL');
    let captured = false;
    const requestSessionPromise = service.capture().then((session) => {
      captured = true;
      return session;
    });
    await Promise.resolve();

    expect(captured).toBe(false);
    persistence.resolve();
    await Promise.all([agentSelection, permissionSelection]);
    const requestSession = await requestSessionPromise;

    expect(requestSession.isPlanMode()).toBe(true);
    expect(requestSession.preparePrompt('Change a file')).toContain('read-only');
    // The captured Plan agent writes nothing, so nothing is even asked.
    await expect(requestSession.authorize('finalDiff')).resolves.toBe(false);
    expect(approvals.request).not.toHaveBeenCalled();
  });

  it('asks again as soon as a looser mode is turned off under a running request', async () => {
    configuration.permissionMode = 'AUTO_EDIT';
    const approvals = { request: vi.fn(async () => false) };
    const service = new SessionControlService(state, configuration, approvals);
    const session = await service.capture();
    await expect(session.authorize('finalDiff')).resolves.toBe(true);

    configuration.permissionMode = 'ASK';

    await expect(session.authorize('finalDiff')).resolves.toBe(false);
    expect(approvals.request).toHaveBeenCalledTimes(1);
  });

  it('does not let a policy mutation started after submission change the captured request', async () => {
    configuration.selectAgentMode.mockImplementation(async (mode: AgentMode) => {
      configuration.agentMode = mode;
    });
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    const requestSessionPromise = service.capture();
    const laterSelection = service.selectAgentMode('PLAN');
    const requestSession = await requestSessionPromise;
    await laterSelection;

    expect(requestSession.isPlanMode()).toBe(false);
    expect(requestSession.preparePrompt('Change a file')).toBe('Change a file');
    expect(configuration.agentMode).toBe('PLAN');
  });

  it('remembers one approved routine-access request for the current workspace', async () => {
    let routineAccessRemembered = false;
    const approvals = {
      request: vi.fn(async () => true),
    };
    const approvalMemory = {
      hasRoutineAccess: vi.fn(() => routineAccessRemembered),
      rememberRoutineAccess: vi.fn(async () => {
        routineAccessRemembered = true;
      }),
    };
    const service = new SessionControlService(state, configuration, approvals, approvalMemory);

    await expect(service.authorize('workspaceContext')).resolves.toBe(true);
    await expect(service.authorize('editGeneration')).resolves.toBe(true);
    await expect(service.authorize('workspaceContext')).resolves.toBe(true);

    expect(approvals.request).toHaveBeenCalledOnce();
    expect(approvals.request).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'workspaceContext' }),
    );
    expect(approvalMemory.rememberRoutineAccess).toHaveBeenCalledOnce();

    await expect(service.authorize('finalDiff')).resolves.toBe(true);
    expect(approvals.request).toHaveBeenCalledTimes(2);
  });

  it('Strict asks every time and never uses or writes the remembered routine access', async () => {
    configuration.permissionMode = 'ENTERPRISE_LOCKED';
    const approvals = { request: vi.fn(async () => true) };
    const approvalMemory = {
      hasRoutineAccess: vi.fn(() => true),
      rememberRoutineAccess: vi.fn(async () => undefined),
    };
    const service = new SessionControlService(state, configuration, approvals, approvalMemory);

    await expect(service.authorize('workspaceContext')).resolves.toBe(true);
    await expect(service.authorize('editGeneration')).resolves.toBe(true);

    expect(approvals.request).toHaveBeenCalledTimes(2);
    expect(approvalMemory.rememberRoutineAccess).not.toHaveBeenCalled();
  });

  it('confirms Full Access inside the workbench once and then persists it', async () => {
    const approvals = {
      request: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
    };
    configuration.selectPermissionMode.mockImplementation(async (mode: PermissionMode) => {
      configuration.permissionMode = mode;
      return true;
    });
    const service = new SessionControlService(state, configuration, approvals);

    await expect(service.selectPermissionMode('BYPASS_PERMISSIONS')).resolves.toBe(false);
    expect(configuration.selectPermissionMode).not.toHaveBeenCalled();

    await expect(service.selectPermissionMode('BYPASS_PERMISSIONS')).resolves.toBe(true);
    expect(configuration.selectPermissionMode).toHaveBeenCalledWith('BYPASS_PERMISSIONS');
    expect(approvals.request).toHaveBeenCalledTimes(2);
  });

  // Clamped before anything else: a request the organization has already ruled
  // out must never reach the Autonomous Scoped confirmation dialog.
  it('clamps a requested mode to the organization floor before persisting it', async () => {
    state.snapshot = { organizationPolicy: { minimumPermissionMode: 'ASK' } };
    configuration.selectPermissionMode.mockImplementation(async (mode: PermissionMode) => {
      configuration.permissionMode = mode;
      return true;
    });
    const approvals = { request: vi.fn(async () => true) };
    const service = new SessionControlService(state, configuration, approvals);

    await expect(service.selectPermissionMode('AUTONOMOUS_SCOPED')).resolves.toBe(true);

    expect(configuration.selectPermissionMode).toHaveBeenCalledWith('ASK');
    expect(patches).toEqual([{ permissionMode: 'ASK' }]);
    expect(approvals.request).not.toHaveBeenCalled();
  });

  it('leaves a request already at or under the organization floor untouched', async () => {
    state.snapshot = { organizationPolicy: { minimumPermissionMode: 'AUTONOMOUS_SCOPED' } };
    configuration.selectPermissionMode.mockImplementation(async (mode: PermissionMode) => {
      configuration.permissionMode = mode;
      return true;
    });
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    await expect(service.selectPermissionMode('PLAN')).resolves.toBe(true);

    expect(configuration.selectPermissionMode).toHaveBeenCalledWith('PLAN');
  });

  // ADR 0003: ENTERPRISE_LOCKED ("Strict") ranks between PLAN and ASK, so a
  // PLAN ceiling holds it at PLAN rather than letting it keep edit access.
  it('holds Strict under a Plan ceiling', async () => {
    state.snapshot = { organizationPolicy: { minimumPermissionMode: 'PLAN' } };
    configuration.selectPermissionMode.mockImplementation(async (mode: PermissionMode) => {
      configuration.permissionMode = mode;
      return true;
    });
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    await expect(service.selectPermissionMode('ENTERPRISE_LOCKED')).resolves.toBe(true);

    expect(configuration.selectPermissionMode).toHaveBeenCalledWith('PLAN');
  });

  it('says that Bypass waits while the organization policy is not loaded', async () => {
    configuration.selectPermissionMode.mockResolvedValue(true);
    const information = vi.mocked(vscode.window.showInformationMessage);
    information.mockClear();
    const service = new SessionControlService(state, configuration, {
      request: vi.fn(async () => true),
    });

    await service.selectPermissionMode('BYPASS_PERMISSIONS');
    expect(information).toHaveBeenCalledTimes(1);
    expect(information.mock.calls[0]?.[0]).toContain('waiting');

    state.snapshot = { organizationPolicy: { minimumPermissionMode: null } };
    await service.selectPermissionMode('BYPASS_PERMISSIONS');
    expect(information).toHaveBeenCalledTimes(1);
  });

  it('applies final diffs without another approval after Full Access has been enabled', async () => {
    configuration.permissionMode = 'AUTONOMOUS_SCOPED';
    const approvals = {
      request: vi.fn(async () => true),
    };
    const service = new SessionControlService(state, configuration, approvals);

    await expect(service.authorize('finalDiff')).resolves.toBe(true);
    expect(approvals.request).not.toHaveBeenCalled();
  });

  it('requires command review with exact details after Full Access has been enabled', async () => {
    configuration.permissionMode = 'AUTONOMOUS_SCOPED';
    const approvals = {
      request: vi.fn(async () => true),
    };
    const service = new SessionControlService(state, configuration, approvals);
    const details = [`Inspect workspace: node -e "require('fs').readFileSync('../outside.txt')"`];

    await expect(service.authorize('commandExecution', details)).resolves.toBe(true);
    expect(approvals.request).toHaveBeenCalledWith({
      details,
      kind: 'commandExecution',
      message: 'Allow ClawAI to run these safe development commands in this workspace?',
      title: 'Run development commands',
    });
  });
});
