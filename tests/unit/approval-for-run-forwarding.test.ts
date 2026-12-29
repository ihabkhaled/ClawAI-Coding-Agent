import { describe, expect, it, vi } from 'vitest';

import { coordinatorInterruptions } from '../../src/services/agent-coordinator-interruptions';

describe('allow for this run reaches the approval broker', () => {
  it('forwards the choice from the panel to the broker', () => {
    const resolve = vi.fn();
    coordinatorInterruptions(() => ({ resolve }) as never).resolveApproval('one', true, true);
    expect(resolve).toHaveBeenCalledWith('one', true, true);
  });
});
