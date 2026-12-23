import { describe, expect, it, vi } from 'vitest';

import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';

import type { RuntimeRunStart } from '../../src/services/runtime-run-service';

const start: RuntimeRunStart = {
  runId: 'runtime:client-0001',
  turnId: 'turn:client-0001',
  threadId: 'thread:client-0001',
  clientRequestId: 'request:client-0001',
  idempotencyKey: 'request:client-0001',
  prompt: 'Summarise the attached file',
  manifestHash: `sha256:${'a'.repeat(64)}`,
  toolCatalogHash: `sha256:${'b'.repeat(64)}`,
  provider: 'AUTO',
  model: 'AUTO',
  epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
  definitions: [],
  budget: {
    maxModelTurns: 10,
    maxToolCalls: 20,
    maxToolRounds: 20,
    maxRepairAttempts: 1,
    maxRuntimeMs: 60_000,
    maxOutputBytes: 1_048_576,
    maxToolResultBytes: 262_144,
  },
};

async function sent(input: RuntimeRunStart): Promise<unknown> {
  const startRuntime = vi.fn(async (_request: unknown) => ({
    runId: 'runtime:backend-0001',
    generation: 'generation:0001',
    messageId: 'message:backend-0001',
    sequence: 1,
    replayed: false,
  }));
  const store = {
    delete: async () => undefined,
    load: async () => undefined,
    save: async () => undefined,
  };
  await new BackendRuntimeTransport(() => ({ startRuntime }) as never, store).start(input);
  return startRuntime.mock.calls[0]?.[0];
}

describe('attachments on the wire of a run start', () => {
  // They were uploaded and handed to the run, then left out of the request:
  // the model never saw a file attached to an agent run.
  it('sends the ids of the uploaded files', async () => {
    await expect(sent({ ...start, fileIds: ['file-1', 'file-2'] })).resolves.toMatchObject({
      fileIds: ['file-1', 'file-2'],
    });
  });

  it('sends no field at all without attachments', async () => {
    await expect(sent(start)).resolves.not.toHaveProperty('fileIds');
    await expect(sent({ ...start, fileIds: [] })).resolves.not.toHaveProperty('fileIds');
  });
});
