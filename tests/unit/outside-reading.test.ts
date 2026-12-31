import { describe, expect, it } from 'vitest';

import { runtimeProtocolWireDescriptorSchema } from '../../src/backend/contracts';
import { outsideReadingField } from '../../src/core/outside-reading';

const base = {
  typed: 'summarise https://youtu.be/abc',
  attachments: [],
  writes: false,
  permissionMode: 'AUTONOMOUS_SCOPED' as const,
};

describe('asking the server to read text from outside', () => {
  it.each([
    ['a typed link in a read-only run', {}],
    ['an attachment in a read-only run', { typed: 'sum it', attachments: ['a.md'] }],
    [
      'an attachment in a run that may write',
      { typed: 'sum it', attachments: ['a.md'], writes: true },
    ],
  ])('asks for %s', (_name, turn) => {
    expect(outsideReadingField({ ...base, ...turn })).toEqual({ outsideReading: true });
  });

  it.each([
    ['a link in a run that may write', { writes: true }],
    ['a file name that looks like a domain', { typed: 'open index.ts' }],
    ['bypass mode, which never asks', { permissionMode: 'BYPASS_PERMISSIONS' as const }],
    [
      'bypass mode with a file',
      {
        permissionMode: 'BYPASS_PERMISSIONS' as const,
        attachments: ['a.md', 'b.md'],
        writes: true,
      },
    ],
  ])('asks for nothing with %s', (_name, turn) => {
    expect(outsideReadingField({ ...base, ...turn })).toEqual({});
  });

  it('reads the server offer from the protocol answer, and only a true boolean', () => {
    const answer = {
      features: { capabilityManifest: true, orderedRunEvents: true, toolExecution: true },
      limits: { maxActiveRuns: 8, maxEventBytes: 1_048_576 },
      preferred: '2.0',
      transports: ['sse'],
      versions: ['2.0'],
    };
    const parsed = (outsideReading: unknown) =>
      runtimeProtocolWireDescriptorSchema.parse({ ...answer, startFields: { outsideReading } })
        .startFields?.outsideReading;

    expect(parsed(true)).toBe(true);
    expect(parsed('yes')).toBeUndefined();
  });
});
