import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '../../src/backend/backend-errors';
import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';

import type { RuntimeStartRequest } from '../../src/backend/backend-client.types';
import type { RuntimeStartCarriers } from '../../src/core/runtime-start-carriers.types';

const ack = {
  runId: 'runtime:backend-0001',
  generation: 'generation:0001',
  messageId: 'message:0001',
  sequence: 1,
  replayed: false,
};

async function start(carriers: RuntimeStartCarriers, knowsField: boolean, status = 400) {
  const startRuntime = vi.fn(async (request: RuntimeStartRequest) => {
    if (!knowsField && 'parentThreadId' in request) {
      throw new BackendRequestError('Unrecognized key: parentThreadId', status, false);
    }
    return ack;
  });
  const transport = new BackendRuntimeTransport(() => ({ startRuntime }) as never, {
    delete: async () => undefined,
    load: async () => undefined,
    save: async () => undefined,
  });
  await transport.start({
    runId: 'runtime:client-0001',
    turnId: 'turn:client-0001',
    threadId: 'thread:child',
    clientRequestId: 'request:client-0001',
    idempotencyKey: 'request:client-0001',
    prompt: 'Look it up',
    carriers,
    manifestHash: `sha256:${'a'.repeat(64)}`,
    toolCatalogHash: `sha256:${'b'.repeat(64)}`,
    provider: 'AUTO',
    model: 'AUTO',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    definitions: [],
    budget: {} as never,
  });
  return startRuntime.mock.calls.map(([request]) => request);
}

const carriers = { researchMode: 'SEARCH', parentThreadId: 'thread:parent' } as const;

describe('a run start that names the parent conversation', () => {
  it('sends it once to a server that takes it', async () => {
    const sent = await start(carriers, true);

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject(carriers);
  });

  it('drops it and tries once more when an older server refuses the field', async () => {
    const sent = await start(carriers, false);

    expect(sent).toHaveLength(2);
    expect(sent[1]).not.toHaveProperty('parentThreadId');
    expect(sent[1]).toMatchObject({
      researchMode: 'SEARCH',
      idempotencyKey: 'request:client-0001',
    });
  });

  it('does not retry any other failure', async () => {
    await expect(start(carriers, false, 402)).rejects.toThrow('parentThreadId');
  });
});
