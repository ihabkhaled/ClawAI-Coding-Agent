import { describe, expect, it, vi } from 'vitest';

import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';

import type {
  AutoReviewCandidate,
  AutoReviewOutcome,
  AutoReviewPort,
} from '../../src/core/auto-review.types';
import type { ProjectPolicy } from '../../src/core/policy-v2';
import type { ApprovalReceipt } from '../../src/core/run-approval-receipt.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const invocation: ToolInvocation = {
  schemaVersion: '2.0',
  invocationId: 'invocation:auto-review',
  runId: 'runtime:auto-review',
  turnId: 'turn:auto-review',
  toolName: 'workspace.files',
  toolVersion: '2.0.0',
  operation: 'create',
  arguments: { rootKey: 'workspace-1', path: 'src/app.ts', content: 'export {};' },
  targetId: 'target:workspace',
  epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
  idempotencyKey: 'idempotency:auto-review',
  requestedAt: '2026-12-23T10:00:00.000Z',
};

function setup(outcome: AutoReviewOutcome | Error, project: Partial<ProjectPolicy> = {}) {
  const approve = vi.fn(async () => true);
  const receipts: ApprovalReceipt[] = [];
  const adapter = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace',
      mode: () => 'MANUAL',
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      approve,
    },
    {
      load: async () => ({
        deniedEffects: [],
        maximumRisk: 'R4',
        requireApproval: [],
        rules: [],
        ...project,
      }),
    },
  );
  adapter.recordApprovalsIn(
    {
      recordApprovalReceipt: async (receipt) => {
        receipts.push(receipt);
      },
    },
    () => undefined,
  );
  const review = vi.fn(async (_candidate: AutoReviewCandidate, _signal?: AbortSignal) => {
    if (outcome instanceof Error) throw outcome;
    return outcome;
  });
  const userDecided = vi.fn<AutoReviewPort['userDecided']>();
  const detach = adapter.autoReview.attach({ review, userDecided });
  const decisions = () => receipts.map(({ decision, decidedBy }) => `${decision} by ${decidedBy}`);
  return { adapter, approve, decisions, detach, review, userDecided };
}

describe('reviewed auto mode at the policy', () => {
  it('runs an approved call without a card, once, and journals the reviewer', async () => {
    const { adapter, approve, decisions } = setup({ kind: 'approved' });

    await expect(adapter.evaluate(invocation)).resolves.toMatchObject({ decision: 'allow' });

    expect(approve).not.toHaveBeenCalled();
    expect(decisions()).toEqual(['approved by reviewer']);
    expect(() => {
      adapter.consumeCapability(invocation);
    }).not.toThrow();
  });

  it('refuses a blocked call without a card, in words that are not the model’s', async () => {
    const { adapter, approve, decisions } = setup({ kind: 'blocked' });

    await expect(adapter.evaluate(invocation)).resolves.toMatchObject({
      decision: 'deny',
      code: 'REVIEWER_BLOCKED',
    });

    expect(approve).not.toHaveBeenCalled();
    expect(decisions()).toEqual(['denied by reviewer']);
  });

  it('shows the card after an unsure verdict, and journals both', async () => {
    const { adapter, approve, decisions, userDecided } = setup({
      kind: 'ask',
      cause: 'unsure',
      reviewed: true,
    });

    await expect(adapter.evaluate(invocation)).resolves.toMatchObject({ decision: 'allow' });

    expect(approve).toHaveBeenCalledTimes(1);
    expect(decisions()).toEqual(['deferred by reviewer', 'approved by user']);
    expect(userDecided).toHaveBeenCalledWith(expect.anything(), 'unsure', true);
  });

  it('shows the card when the reviewer breaks', async () => {
    const { adapter, approve, decisions } = setup(new Error('broken'));

    await adapter.evaluate(invocation);

    expect(approve).toHaveBeenCalledTimes(1);
    expect(decisions()).toEqual(['approved by user']);
  });

  it('never reaches the reviewer for a denied call, and marks what a rule insists on', async () => {
    const denied = setup({ kind: 'approved' }, { deniedEffects: ['workspace-write'] });
    await expect(denied.adapter.evaluate(invocation)).resolves.toMatchObject({ decision: 'deny' });
    expect(denied.review).not.toHaveBeenCalled();

    const required = setup(
      { kind: 'ask', cause: 'policy', reviewed: false },
      { requireApproval: ['workspace-write'] },
    );
    await required.adapter.evaluate(invocation);
    expect(required.review.mock.calls[0]?.[0]).toMatchObject({ personRequired: true });

    const secured = setup({ kind: 'ask', cause: 'policy', reviewed: false });
    await secured.adapter.evaluate({
      ...invocation,
      arguments: { ...invocation.arguments, path: '.vscode/settings.json' },
    });
    expect(secured.review.mock.calls[0]?.[0]).toMatchObject({ personRequired: true });
  });

  it('shows no card and gives no answer when the run stopped during the review', async () => {
    const controller = new AbortController();
    const { adapter, approve, decisions, review } = setup({ kind: 'approved' });
    review.mockImplementationOnce(async () => {
      controller.abort(new Error('Run cancelled'));
      return { kind: 'approved' };
    });

    await expect(adapter.evaluate(invocation, controller.signal)).rejects.toThrow('Run cancelled');

    expect(approve).not.toHaveBeenCalled();
    expect(decisions()).toEqual([]);
  });

  it('puts every question to the person again once detached', async () => {
    const { adapter, approve, detach, review } = setup({ kind: 'approved' });
    detach();

    await adapter.evaluate(invocation);

    expect(review).not.toHaveBeenCalled();
    expect(approve).toHaveBeenCalledTimes(1);
  });
});
