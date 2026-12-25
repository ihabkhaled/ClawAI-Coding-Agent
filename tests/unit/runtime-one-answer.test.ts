import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: { getConfiguration: () => ({ inspect: () => ({}) }) },
}));

import { runtimeOneAnswer } from '../../src/services/runtime-one-answer';

import type { RuntimeRunStart } from '../../src/services/runtime-run-service.types';

const FIELDS = { readOnly: true, routingMode: true, emptyReadOnlyCatalog: true };
const question = { threadId: 'thread-0001', content: 'Summarize', routingMode: 'AUTO' } as const;

function lab(
  options: {
    readonly fields?: object;
    readonly enabled?: boolean;
    readonly events?: readonly { type: string; payload: object }[];
  } = {},
) {
  const start = vi.fn(async (input: RuntimeRunStart) => ({ runId: input.runId }));
  const cancel = vi.fn(async () => undefined);
  const events = options.events ?? [
    { type: 'model.delta', payload: { text: 'Short ' } },
    { type: 'model.delta', payload: { text: 'answer.' } },
    { type: 'run.completed', payload: {} },
  ];
  const ask = runtimeOneAnswer({
    enabled: () => options.enabled ?? true,
    protocol: () =>
      ({
        mode: 'runtime-v2',
        version: '2.0',
        descriptor: { startFields: options.fields ?? FIELDS },
      }) as never,
    transport: { start, cancel, submitResult: async () => undefined },
    stream: {
      follow: async (_runId, _runtime, observer) => {
        for (const event of events) await observer.onEvent(event as never);
      },
    },
    epochs: () => ({ account: 1, workspace: 1, target: 1, policy: 1 }),
  });
  return { ask, start, cancel };
}

describe('one answer with no tools on Runtime V2', () => {
  it('starts a read-only run with an empty catalog and returns the text', async () => {
    const { ask, start, cancel } = lab();

    await expect(ask(question)).resolves.toBe('Short answer.');

    expect(start.mock.calls[0]?.[0]).toMatchObject({
      definitions: [],
      carriers: { readOnly: true },
      prompt: 'Summarize',
      provider: 'AUTO',
    });
    expect(cancel).not.toHaveBeenCalled();
  });

  it.each([
    ['the switch is off', { enabled: false }],
    ['the server does not name the empty catalog', { fields: { readOnly: true } }],
    ['the server cannot hold a run to reading', { fields: { emptyReadOnlyCatalog: true } }],
  ])('keeps the older path while %s', async (_why, options) => {
    const { ask, start } = lab(options);

    await expect(ask(question)).resolves.toBeUndefined();
    expect(start).not.toHaveBeenCalled();
  });

  it('keeps the older path for a question longer than a run start takes', async () => {
    const { ask, start } = lab();

    await expect(ask({ ...question, content: 'x'.repeat(32_769) })).resolves.toBeUndefined();
    expect(start).not.toHaveBeenCalled();
  });

  it('fails with the reason when the run fails, and does not answer with half a text', async () => {
    const { ask } = lab({
      events: [
        { type: 'model.delta', payload: { text: 'half' } },
        { type: 'run.failed', payload: { reason: { code: 'X', message: 'No credit' } } },
      ],
    });

    await expect(ask(question)).rejects.toThrow('No credit');
  });

  it('does not pass off half a text as the answer when the run is cancelled', async () => {
    const { ask } = lab({
      events: [
        { type: 'model.delta', payload: { text: 'half' } },
        { type: 'run.cancelled', payload: {} },
      ],
    });

    await expect(ask(question)).rejects.toThrow('ClawAI request failed.');
  });

  it('cancels a run whose stream ended without an end, so it stops generating', async () => {
    const { ask, cancel } = lab({ events: [] });

    await expect(ask(question)).rejects.toThrow('empty answer');
    expect(cancel).toHaveBeenCalledOnce();
  });
});
