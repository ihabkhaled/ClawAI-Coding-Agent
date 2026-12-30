import { describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showInformationMessage: vi.fn(), showWarningMessage: vi.fn() },
}));

import { SessionControlService } from '../../src/services/session-control-service';

function setup(options: { limit?: 'AUTONOMOUS_SCOPED' | 'ASK'; answer?: boolean } = {}) {
  let mode = 'ASK';
  let limit = options.limit;
  const patches: { permissionMode?: string }[] = [];
  const confirm = vi.fn(async () => options.answer ?? true);
  const approvals = { request: vi.fn(async () => true) };
  const configuration = {
    read: () => ({ agentMode: 'AUTO', permissionMode: mode }),
    workspacePermissionLimit: () => limit,
    removeWorkspacePermissionLimit: vi.fn(async () => {
      limit = undefined;
    }),
    selectPermissionMode: vi.fn(async (next: string) => {
      if (limit !== undefined) return false;
      mode = next;
      return true;
    }),
  };
  const service = new SessionControlService(
    {
      update: (patch: { permissionMode?: string }) => patches.push(patch),
      snapshot: { organizationPolicy: undefined },
    },
    configuration as never,
    approvals,
    undefined,
    undefined,
    confirm,
  );
  return { service, confirm, approvals, configuration, patches };
}

describe('choosing a looser approval mode', () => {
  it('asks once, in front of the person, and the selector follows', async () => {
    const run = setup();

    await expect(run.service.selectPermissionMode('BYPASS_PERMISSIONS')).resolves.toBe(true);

    expect(run.confirm).toHaveBeenCalledTimes(1);
    expect(run.approvals.request).not.toHaveBeenCalled();
    expect(run.patches.at(-1)).toEqual({ permissionMode: 'BYPASS_PERMISSIONS' });
  });

  it('names the workspace line in the same question and removes it on yes', async () => {
    const run = setup({ limit: 'AUTONOMOUS_SCOPED' });

    await expect(run.service.selectPermissionMode('BYPASS_PERMISSIONS')).resolves.toBe(true);

    expect(run.confirm).toHaveBeenCalledTimes(1);
    expect(run.confirm.mock.calls[0]?.join(' ')).toContain('.vscode/settings.json');
    expect(run.configuration.removeWorkspacePermissionLimit).toHaveBeenCalledTimes(1);
  });

  it('asks before removing a workspace line even for a mode that needs no warning', async () => {
    const run = setup({ limit: 'ASK' });

    await expect(run.service.selectPermissionMode('AUTO_EDIT')).resolves.toBe(true);

    expect(run.confirm).toHaveBeenCalledTimes(1);
  });

  it('keeps the workspace line and the old mode on no', async () => {
    const run = setup({ limit: 'AUTONOMOUS_SCOPED', answer: false });

    await expect(run.service.selectPermissionMode('BYPASS_PERMISSIONS')).resolves.toBe(false);

    expect(run.configuration.removeWorkspacePermissionLimit).not.toHaveBeenCalled();
    expect(run.patches.at(-1)).toEqual({ permissionMode: 'ASK' });
  });
});

describe('an organization floor', () => {
  it('says why the chosen mode was not taken', async () => {
    const service = new SessionControlService(
      {
        update: () => undefined,
        snapshot: { organizationPolicy: { minimumPermissionMode: 'PLAN' } },
      } as never,
      {
        read: () => ({ permissionMode: 'PLAN' }),
        selectPermissionMode: async () => true,
      } as never,
      { request: async () => true },
    );

    await service.selectPermissionMode('ASK');

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('organization'),
    );
  });
});

describe("the panel's own Turn on button", () => {
  it('is the answer, so nothing is asked again', async () => {
    const run = setup({ limit: 'AUTONOMOUS_SCOPED' });

    await expect(run.service.selectPermissionMode('BYPASS_PERMISSIONS', true)).resolves.toBe(true);

    expect(run.confirm).not.toHaveBeenCalled();
    expect(run.configuration.removeWorkspacePermissionLimit).toHaveBeenCalledTimes(1);
  });

  it('answers for Bypass only', async () => {
    const run = setup();

    await run.service.selectPermissionMode('AUTONOMOUS_SCOPED', true);

    expect(run.confirm).toHaveBeenCalledTimes(1);
  });
});
