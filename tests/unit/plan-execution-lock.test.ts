import { describe, expect, it, vi } from 'vitest';

import { PlanExecutionLock } from '../../src/services/plan-execution-lock';

import type { AgentMode } from '../../src/core/agent-mode.types';
import type { PermissionMode } from '../../src/core/permission-policy.types';

function harness(
  permissionMode: PermissionMode,
  agentMode: AgentMode = 'AUTO',
  alsoAgentSelector = true,
) {
  const modes = { agentMode, permissionMode };
  const refused = new Set<PermissionMode>();
  const selector = {
    selectAgentMode: vi.fn(async (mode: AgentMode) => {
      modes.agentMode = mode;
    }),
    selectPermissionMode: vi.fn(async (mode: PermissionMode) => {
      if (refused.has(mode)) return false;
      modes.permissionMode = mode;
      return true;
    }),
  };
  const lock = new PlanExecutionLock({ read: () => ({ ...modes }) }, selector, alsoAgentSelector);
  return { lock, modes, refused, selector };
}

describe('PlanExecutionLock without the Agent selector', () => {
  it('locks and releases the permission mode only, and writes no workspace setting', async () => {
    const { lock, modes, selector } = harness('AUTO_EDIT', 'AUTO', false);

    await expect(lock.lock()).resolves.toBe(true);
    expect(modes).toEqual({ agentMode: 'AUTO', permissionMode: 'PLAN' });
    await expect(lock.release()).resolves.toBe(true);

    expect(modes).toEqual({ agentMode: 'AUTO', permissionMode: 'AUTO_EDIT' });
    expect(selector.selectAgentMode).not.toHaveBeenCalled();
  });
});

describe('PlanExecutionLock', () => {
  it('closes both modes and gives back the one the user had', async () => {
    const { lock, modes } = harness('AUTO_EDIT');
    await expect(lock.lock()).resolves.toBe(true);
    expect(modes).toEqual({ agentMode: 'PLAN', permissionMode: 'PLAN' });
    await lock.lock();
    await expect(lock.release()).resolves.toBe(true);
    expect(modes).toEqual({ agentMode: 'AUTO', permissionMode: 'AUTO_EDIT' });
  });

  it('asks for every change when the user was already in Plan', async () => {
    const { lock, modes } = harness('PLAN', 'PLAN');
    await lock.lock();
    await lock.release();
    expect(modes.permissionMode).toBe('ASK');
  });

  it('keeps a stricter mode the user chose during the review', async () => {
    const { lock, modes, selector } = harness('AUTONOMOUS_SCOPED');
    await lock.lock();
    modes.permissionMode = 'ASK';
    await expect(lock.release()).resolves.toBe(true);
    expect(modes.permissionMode).toBe('ASK');
    expect(selector.selectPermissionMode).toHaveBeenCalledTimes(1);
  });

  it('stays closed when an autonomous mode is not confirmed or a ceiling forbids it', async () => {
    const { lock, modes, refused } = harness('AUTONOMOUS_SCOPED');
    await lock.lock();
    refused.add('AUTONOMOUS_SCOPED');
    await expect(lock.release()).resolves.toBe(false);
    expect(modes).toEqual({ agentMode: 'PLAN', permissionMode: 'PLAN' });
  });

  it('reports a lock that did not close', async () => {
    const { lock, refused } = harness('ASK');
    refused.add('PLAN');
    await expect(lock.lock()).resolves.toBe(false);
  });
});
