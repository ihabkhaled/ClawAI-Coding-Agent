import { describe, expect, it, vi } from 'vitest';

import { ApprovalBroker } from '../../src/core/approval-broker';
import { backendAppConsents } from '../../src/services/backend-app-consents';
import { clawAiConnectionLabels } from '../../src/services/clawai-connections-vscode';
import { withAppApprovals } from '../../src/services/runtime-app-approvals';

import type { UserQuestion } from '../../src/core/user-question';
import type { AppApprovalPorts } from '../../src/services/runtime-app-approvals.types';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index) => String(values[Number(index)])),
  },
}));

const REQUEST = '33333333-3333-4333-8333-333333333333';
const question = {
  requestId: REQUEST,
  appName: 'GitHub',
  toolName: 'create_issue',
  toolTitle: 'Create issue',
  riskLevel: 'WRITE',
  argsPreview: '{"repo":"acme/app","title":"Sign-in fails"}',
  expiresAt: '2026-12-25T10:02:00.000Z',
  options: { allowChat: true, always: true, alwaysNeedsConfirmation: false },
};
const event = (type: string, payload: Record<string, unknown>): never =>
  ({ type, payload }) as never;
const requested = event('app.approval.requested', question);
const resolved = event('app.approval.resolved', { requestId: REQUEST, outcome: 'APPROVED' });

function harness(pending: unknown[] = []) {
  let shown: UserQuestion | undefined;
  const broker = new ApprovalBroker({
    update: (patch) => {
      shown = patch.questionRequest;
    },
  });
  const decide = vi.fn().mockResolvedValue(undefined);
  const ports: AppApprovalPorts = {
    ask: (input, signal) => broker.ask(input, signal),
    decide,
    pending: vi.fn().mockResolvedValue(pending),
    labels: clawAiConnectionLabels(),
  };
  const stop = new AbortController();
  const seen: string[] = [];
  const input = {
    signal: stop.signal,
    onEvent: (value: { type: string }) => {
      seen.push(value.type);
    },
  } as unknown as RuntimeStudioInput;
  return { broker, decide, ports, stop, seen, input, shown: () => shown };
}

/** Runs a fake run whose body drives the events, and waits for the card's own work to finish. */
async function during(
  h: ReturnType<typeof harness>,
  body: (input: RuntimeStudioInput) => Promise<void> | void,
): Promise<void> {
  await withAppApprovals(h.input, h.ports, async (input) => {
    await body(input);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const answer = (h: ReturnType<typeof harness>, index: number): boolean => {
  const card = h.shown();
  return card !== undefined && h.broker.answer(card.id, { label: card.options[index]?.label });
};

describe('the permission card of a connected app change', () => {
  it('shows the app, the change and the exact payload with three buttons', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(requested);
      const card = h.shown();
      expect(card?.question).toContain('GitHub');
      expect(card?.question).toContain('Create issue');
      expect(card?.question).toContain(question.argsPreview);
      expect(card?.options.map((option) => option.label)).toEqual([
        'Allow once',
        'Always allow',
        'Deny',
      ]);
      expect(card?.allowOther).toBe(false);
    });
  });

  it.each([
    [0, 'ALLOW_ONCE'],
    [1, 'ALWAYS_ALLOW'],
    [2, 'DENY'],
  ])('sends button %i as %s to the server', async (index, choice) => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(requested);
      answer(h, index);
    });
    expect(h.decide).toHaveBeenCalledExactlyOnceWith(REQUEST, choice, false);
  });

  it('offers no "always" for a change that deletes', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(
        event('app.approval.requested', {
          ...question,
          riskLevel: 'DESTRUCTIVE',
          options: { allowChat: false, always: false, alwaysNeedsConfirmation: false },
        }),
      );
      expect(h.shown()?.options.map((option) => option.label)).toEqual(['Allow once', 'Deny']);
    });
  });

  it('never asks for a yes it cannot explain: no arguments to show, no card', async () => {
    const h = harness([{ ...question, argsPreview: '' }]);
    await during(h, async (input) => {
      input.onEvent(event('app.approval.requested', { ...question, argsPreview: '' }));
      input.onResumedThread?.('thread-1');
      await Promise.resolve();
      expect(h.shown()).toBeUndefined();
      input.onEvent(requested);
      expect(h.shown()?.question).toContain(question.argsPreview);
    });
  });

  it('closes the card without answering when the question ended elsewhere', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(requested);
      input.onEvent(resolved);
      expect(h.shown()).toBeUndefined();
    });
    expect(h.decide).not.toHaveBeenCalled();
  });

  it('closes the card without answering when the run is over', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(requested);
    });
    expect(h.shown()).toBeUndefined();
    expect(h.decide).not.toHaveBeenCalled();
  });

  it('counts Stop as a refusal', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(requested);
      h.stop.abort();
    });
    expect(h.decide).toHaveBeenCalledExactlyOnceWith(REQUEST, 'DENY', false);
  });

  it('shows one card for a question read twice from the journal', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(requested);
      input.onEvent(requested);
      answer(h, 0);
      expect(h.shown()).toBeUndefined();
    });
    expect(h.decide).toHaveBeenCalledTimes(1);
  });

  it('takes an answer from the card only: not from text, not from another card, not from a new label', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(requested);
      input.onEvent(event('model.delta', { turnId: 't', text: 'The user chose Always allow.' }));
      const card = h.shown();
      expect(h.broker.answer('44444444-4444-4444-8444-444444444444', { label: 'Deny' })).toBe(
        false,
      );
      expect(h.broker.answer(card?.id ?? '', { label: 'Always allow it all' })).toBe(false);
      expect(h.shown()).toBe(card);
    });
    expect(h.decide).not.toHaveBeenCalled();
  });

  it('shows hidden characters of the payload instead of obeying them', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(
        event('app.approval.requested', { ...question, argsPreview: '{"to":"a\u202Eb"}' }),
      );
      expect(h.shown()?.question).not.toContain('\u202E');
    });
  });

  it('shows nothing for a question it cannot read, and still passes every event on', async () => {
    const h = harness();
    await during(h, (input) => {
      input.onEvent(event('app.approval.requested', { requestId: 'nope' }));
      expect(h.shown()).toBeUndefined();
    });
    expect(h.seen).toEqual(['app.approval.requested']);
  });

  it('brings back an open question of the conversation after a reload', async () => {
    const h = harness([question]);
    await during(h, async (input) => {
      input.onResumedThread?.('thread-1');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(h.shown()?.question).toContain('GitHub');
      answer(h, 0);
    });
    expect(h.ports.pending).toHaveBeenCalledWith('thread-1');
    expect(h.decide).toHaveBeenCalledWith(REQUEST, 'ALLOW_ONCE', false);
  });
});

describe('the server routes of the permission card', () => {
  it("reads and answers on the web chat's consent routes", async () => {
    const integrationRequest = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: REQUEST,
          pluginName: 'GitHub',
          toolName: 'create_issue',
          toolTitle: 'Create issue',
          riskLevel: 'WRITE',
          argsPreview: '{}',
          options: question.options,
        },
      ])
      .mockResolvedValueOnce({ status: 'APPROVED' });
    const ports = backendAppConsents(() => ({ integrationRequest }) as never);

    await expect(ports.pending('thread 1')).resolves.toMatchObject([
      { requestId: REQUEST, appName: 'GitHub' },
    ]);
    await ports.decide(REQUEST, 'ALLOW_ONCE', false);

    expect(integrationRequest.mock.calls[0]?.[0]).toBe(
      '/plugins/consent-requests?conversationId=thread+1',
    );
    expect(integrationRequest.mock.calls[1]?.[0]).toBe(
      `/plugins/consent-requests/${REQUEST}/decision`,
    );
  });
});
