import { describe, expect, it } from 'vitest';

import { ApprovalBroker } from '../../src/core/approval-broker';

const input = {
  kind: 'runtimeEffect' as const,
  title: 'Approve agent effect',
  message: 'Review',
  repeatKey: 'workspace.files.update',
};

function broker() {
  return new ApprovalBroker({ update: () => undefined });
}

describe('allow for this run', () => {
  it('answers the same kind of call in the same run without asking again', async () => {
    const approvals = broker();
    const first = approvals.request(input, undefined, 'run-1');
    approvals.resolve(approvals.current?.id ?? '', true, true);

    await expect(first).resolves.toBe(true);
    await expect(approvals.request(input, undefined, 'run-1')).resolves.toBe(true);
    expect(approvals.current).toBeUndefined();
  });

  it.each([
    ['another run', 'run-2', input],
    ['another kind of call', 'run-1', { ...input, repeatKey: 'workspace.files.create' }],
    ['a call that may not be repeated', 'run-1', { ...input, repeatKey: undefined }],
  ])('still asks for %s', (_name, runId, next) => {
    const approvals = broker();
    void approvals.request(input, undefined, 'run-1');
    approvals.resolve(approvals.current?.id ?? '', true, true);

    void approvals.request(next as typeof input, undefined, runId);

    expect(approvals.current).toBeDefined();
  });

  it.each([
    ['approved once', true, false],
    ['rejected', false, true],
  ])('remembers nothing when it was %s', (_name, approved, forRun) => {
    const approvals = broker();
    void approvals.request(input, undefined, 'run-1');
    approvals.resolve(approvals.current?.id ?? '', approved, forRun);

    void approvals.request(input, undefined, 'run-1');

    expect(approvals.current).toBeDefined();
  });
});
