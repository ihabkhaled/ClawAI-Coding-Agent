import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { runtimeProtocolWireDescriptorSchema } from '../../src/backend/contracts';
import { RuntimeProtocolService } from '../../src/services/runtime-protocol-service';

/** What the platform answers since it added the optional run-start fields. */
const ANSWER = {
  features: { capabilityManifest: true, orderedRunEvents: true, toolExecution: true },
  limits: { maxActiveRuns: 8, maxEventBytes: 1_048_576 },
  preferred: '2.0',
  startFields: {
    clientIntent: true,
    readOnly: true,
    research: true,
    routingMode: true,
    workspaceContext: true,
  },
  transports: ['sse'],
  versions: ['2.0', '1.0'],
};

describe('a protocol answer that names the optional run-start fields', () => {
  it('still selects Runtime V2 and shows no outdated-server notice', async () => {
    const outdated = vi.fn();
    const service = new RuntimeProtocolService(
      () => ({
        getRuntimeProtocol: async () => runtimeProtocolWireDescriptorSchema.parse(ANSWER),
      }),
      outdated,
    );

    const selection = await service.negotiate();

    expect(selection.mode).toBe('runtime-v2');
    expect(outdated).not.toHaveBeenCalled();
  });
});

async function modeFor(answer: unknown): Promise<string> {
  const service = new RuntimeProtocolService(() => ({
    getRuntimeProtocol: async () => runtimeProtocolWireDescriptorSchema.parse(answer),
  }));
  return (await service.negotiate()).mode;
}

describe('a protocol answer from a newer server', () => {
  it.each([
    ['at the top', { ...ANSWER, somethingNew: { any: 1 } }],
    ['among the features', { ...ANSWER, features: { ...ANSWER.features, extra: true } }],
    ['among the limits', { ...ANSWER, limits: { ...ANSWER.limits, extra: 3 } }],
    ['among the start fields', { ...ANSWER, startFields: { ...ANSWER.startFields, extra: true } }],
  ])('ignores an unknown field %s', async (_where, answer) => {
    await expect(modeFor(answer)).resolves.toBe('runtime-v2');
  });

  it('keeps working without the optional start fields', async () => {
    await expect(modeFor({ ...ANSWER, startFields: undefined })).resolves.toBe('runtime-v2');
  });

  // An optional field this client cannot read is not offered; it never costs the new engine.
  it.each([
    ['a start field of another kind', { startFields: { ...ANSWER.startFields, readOnly: 'v2' } }],
    ['start fields that are null', { startFields: null }],
    ['start fields that are a list', { startFields: ['readOnly'] }],
  ])('keeps Runtime V2 with %s', async (_what, change) => {
    await expect(modeFor({ ...ANSWER, ...change })).resolves.toBe('runtime-v2');
  });

  it('keeps the start fields it can read beside one it cannot', () => {
    const parsed = runtimeProtocolWireDescriptorSchema.parse({
      ...ANSWER,
      startFields: { readOnly: 'v2', workspaceContext: true },
    });

    expect(parsed.startFields?.readOnly).toBeUndefined();
    expect(parsed.startFields?.workspaceContext).toBe(true);
  });

  // The next server adds flags inside `startFields`: an installed agent must keep working.
  it('accepts flags it has never heard of inside the start fields, and reads the ones it has', () => {
    const parsed = runtimeProtocolWireDescriptorSchema.parse({
      ...ANSWER,
      startFields: { ...ANSWER.startFields, emptyReadOnlyCatalog: true, aLaterOne: { any: 1 } },
    });

    expect(parsed.startFields?.emptyReadOnlyCatalog).toBe(true);
    expect(parsed.startFields?.workspaceContext).toBe(true);
    expect(parsed.startFields).not.toHaveProperty('aLaterOne');
  });

  it.each([
    ['no versions', { ...ANSWER, versions: undefined }],
    ['a feature missing', { ...ANSWER, features: { capabilityManifest: true } }],
    ['a limit of the wrong kind', { ...ANSWER, limits: { ...ANSWER.limits, maxActiveRuns: '8' } }],
  ])('still refuses a known field that is wrong: %s', async (_what, answer) => {
    await expect(modeFor(answer)).resolves.toBe('legacy-v1');
  });
});
