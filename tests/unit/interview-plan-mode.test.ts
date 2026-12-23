import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { planModeForInterview } from '../../src/services/interview-plan-mode';

import type { AgentMode } from '../../src/core/agent-mode.types';

function ports(start: AgentMode, sticks = true) {
  let mode = start;
  return {
    agentMode: () => mode,
    selectAgentMode: vi.fn(async (next: AgentMode) => {
      if (sticks) mode = next;
    }),
    notice: vi.fn(async (_message: string) => undefined),
  };
}

describe('planModeForInterview', () => {
  it.each(['/interview a login page', '  /interview', '/INTERVIEW x'])(
    'turns on Plan mode before %j is sent',
    async (content) => {
      const subject = ports('AUTO');
      await planModeForInterview(content, subject);
      expect(subject.agentMode()).toBe('PLAN');
      expect(subject.notice).toHaveBeenCalledOnce();
    },
  );

  it.each(['interview me', '/interviews', '/verify', 'see /interview'])(
    'leaves the mode alone for %j',
    async (content) => {
      const subject = ports('AUTO');
      await planModeForInterview(content, subject);
      expect(subject.selectAgentMode).not.toHaveBeenCalled();
      expect(subject.notice).not.toHaveBeenCalled();
    },
  );

  it('does not write the setting again when Plan is already on', async () => {
    const subject = ports('PLAN');
    await planModeForInterview('/interview x', subject);
    expect(subject.selectAgentMode).not.toHaveBeenCalled();
  });

  it('refuses to start when Plan mode did not take', async () => {
    const subject = ports('AUTO', false);
    await expect(planModeForInterview('/interview x', subject)).rejects.toThrow('did not start');
    expect(subject.notice).not.toHaveBeenCalled();
  });
});
