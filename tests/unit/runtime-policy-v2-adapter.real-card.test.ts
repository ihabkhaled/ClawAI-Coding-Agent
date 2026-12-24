import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string, ...values: string[]) => message.replace('{0}', values[0] ?? '') },
  window: { showWarningMessage: vi.fn(async () => undefined) },
}));
vi.mock('../../src/infrastructure/browser-tool-executor', () => ({
  browserToolDefinition: { name: 'browser' },
}));
// The read-only review tab needs an editor; the question itself is what these tests are about.
vi.mock('../../src/services/runtime-approval-document', () => ({
  askWithFullText: async (text: string, ask: (preview: string) => Promise<boolean>) => ask(text),
}));

import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import { studioApprovalPorts } from '../../src/services/runtime-studio-helpers';

import type { ApprovalBroker } from '../../src/core/approval-broker';
import type { AutoReviewOutcome, AutoReviewPort } from '../../src/core/auto-review.types';
import type { HookDecision } from '../../src/core/lifecycle-hook.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

function file(length: number): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:real-card:${String(length)}`,
    runId: 'runtime:real-card',
    turnId: 'turn:real-card',
    toolName: 'workspace.files',
    toolVersion: '2.0.0',
    operation: 'create',
    arguments: { rootKey: 'workspace-1', path: 'src/app.ts', content: 'x'.repeat(length) },
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: `idempotency:real-card:${String(length)}`,
    requestedAt: '2026-12-23T10:00:00.000Z',
  };
}

/** The adapter wired with the studio's real approval ports, not a hand-written describeApproval. */
function setup(hook: HookDecision = { blocked: false, reason: 'passed' }) {
  const request = vi.fn(async () => true);
  const emit = vi.fn(async () => hook);
  const ports = studioApprovalPorts(
    { request } as unknown as ApprovalBroker,
    () => undefined,
    {
      inputOf: () => ({ onApproval: vi.fn() }) as unknown as RuntimeStudioInput,
      ownerOf: (runId) => runId,
    },
    { emit },
  );
  const adapter = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace',
      mode: () => 'ASK',
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      ...ports,
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules: [] }),
    },
  );
  return { adapter, request, emit };
}

function reviewer(outcome: AutoReviewOutcome) {
  const review = vi.fn(async (_candidate: unknown, _signal?: AbortSignal) => outcome);
  const port: AutoReviewPort = { review, userDecided: vi.fn() };
  return { port, review };
}

describe('the real approval card in Ask mode', () => {
  it('asks once for an ordinary file', async () => {
    const { adapter, request } = setup();

    await expect(adapter.evaluate(file(100))).resolves.toMatchObject({ decision: 'allow' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('asks once for a file longer than the card, instead of refusing it unseen', async () => {
    const { adapter, request } = setup();

    await expect(adapter.evaluate(file(5_000))).resolves.toMatchObject({ decision: 'allow' });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('reviewed auto mode with the real approval card', () => {
  it('lets the reviewer decide an ordinary file, without a card', async () => {
    const { adapter, request } = setup();
    const { port, review } = reviewer({ kind: 'approved' });
    adapter.autoReview.attach(port);

    await expect(adapter.evaluate(file(1))).resolves.toMatchObject({ decision: 'allow' });

    expect(review.mock.calls[0]?.[0]).toMatchObject({ personRequired: false });
    expect(request).not.toHaveBeenCalled();
  });

  it('refuses when the user hook refuses, and never asks the reviewer or the person', async () => {
    const { adapter, request, emit } = setup({ blocked: true, reason: 'refused' });
    const { port, review } = reviewer({ kind: 'approved' });
    adapter.autoReview.attach(port);

    await expect(adapter.evaluate(file(1))).resolves.toMatchObject({
      decision: 'deny',
      code: 'USER_DENIED',
    });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(review).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('runs the hook once when the reviewer leaves the answer to the person', async () => {
    const { adapter, request, emit } = setup();
    const { port } = reviewer({ kind: 'ask', cause: 'unsure', reviewed: false });
    adapter.autoReview.attach(port);

    await expect(adapter.evaluate(file(1))).resolves.toMatchObject({ decision: 'allow' });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
