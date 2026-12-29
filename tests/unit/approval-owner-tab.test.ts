import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  env: { language: 'en' },
  workspace: {},
  window: {},
}));

import { ApprovalBroker } from '../../src/core/approval-broker';
import { runAsOwner } from '../../src/core/run-owner';
import { RuntimeStudioRuns } from '../../src/services/runtime-studio-runs';

import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

const card = { kind: 'runtimeEffect' as const, title: 't', message: 'm' };

describe('the run that owns a card', () => {
  it('is written on approvals and questions asked from inside it, and on nothing else', async () => {
    const broker = new ApprovalBroker({ update: () => undefined });
    void runAsOwner('request-a', () => broker.request(card));
    expect(broker.current?.ownerRequestId).toBe('request-a');
    broker.cancelAll();
    void broker.request(card);
    expect(broker.current?.ownerRequestId).toBeUndefined();
    broker.cancelAll();
  });

  it('follows a Runtime run through its awaits', async () => {
    const broker = new ApprovalBroker({ update: () => undefined });
    const runs = new RuntimeStudioRuns();
    await runs.during({ requestId: 'request-b' } as RuntimeStudioInput, async () => {
      await Promise.resolve();
      void broker.request(card);
    });
    expect(broker.current?.ownerRequestId).toBe('request-b');
    broker.cancelAll();
  });
});
