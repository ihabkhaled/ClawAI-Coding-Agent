import { describe, expect, it, vi } from 'vitest';

import { ApprovalBroker } from '../../src/core/approval-broker';

const input = { kind: 'runtimeEffect', title: 't', message: 'm' } as const;

describe('approvals of several runs in one window', () => {
  it('withdraws only the cards of the run that ended', async () => {
    const broker = new ApprovalBroker({ update: vi.fn() });
    const first = broker.request(input, undefined, 'run-1');
    const second = broker.request(input, undefined, 'run-2');
    const third = broker.request(input, undefined, 'run-1');
    expect(broker.cancelKind('runtimeEffect', 'run-1')).toBe(true);
    await expect(first).resolves.toBe(false);
    await expect(third).resolves.toBe(false);
    // run-2 is now the one on screen, and still waiting for the person.
    expect(broker.current).toBeDefined();
    broker.cancelCurrent();
    await expect(second).resolves.toBe(false);
  });

  it('keeps the old meaning without a run id: every card of that kind goes', async () => {
    const broker = new ApprovalBroker({ update: vi.fn() });
    const one = broker.request(input, undefined, 'run-1');
    const two = broker.request(input, undefined, 'run-2');
    broker.cancelKind('runtimeEffect');
    await expect(Promise.all([one, two])).resolves.toEqual([false, false]);
  });

  it('leaves another run alone when this run has nothing waiting', () => {
    const broker = new ApprovalBroker({ update: vi.fn() });
    void broker.request(input, undefined, 'run-2');
    expect(broker.cancelKind('runtimeEffect', 'run-1')).toBe(false);
    expect(broker.current).toBeDefined();
  });
});
