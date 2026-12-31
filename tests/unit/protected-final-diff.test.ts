import { describe, expect, it, vi } from 'vitest';

import { decidePermission } from '../../src/core/permission-policy';
import { confirmSafeEdits } from '../../src/services/safe-edit-confirmation';

import type { EditPreview } from '../../src/services/safe-edit-service';
import type { SessionControlPort } from '../../src/services/session-control.types';

async function operationFor(
  previews: EditPreview[],
  additions: readonly string[] = [],
): Promise<string | undefined> {
  const authorize = vi.fn<SessionControlPort['authorize']>(async () => true);
  const session: SessionControlPort = {
    authorize,
    isPlanMode: () => false,
    preparePrompt: (content) => content,
  };
  await confirmSafeEdits({ stage: () => 'id' }, session, previews, 'Edit', undefined, additions);
  return authorize.mock.calls[0]?.[0];
}

const change = (path: string, before: string | null, after: string | null): EditPreview => ({
  path,
  before,
  after,
});

describe('a reviewed edit of a protected file', () => {
  it('is its own question for a create or an update; a delete is named as a delete', async () => {
    await expect(operationFor([change('.vscode/tasks.json', null, '{}')])).resolves.toBe(
      'protectedFinalDiff',
    );
    await expect(
      operationFor([change('src/a.ts', 'a', 'b'), change('.husky/pre-commit', 'a', null)]),
    ).resolves.toBe('deleteFinalDiff');
    await expect(operationFor([change('src/a.ts', 'a', 'b')])).resolves.toBe('finalDiff');
  });

  it('covers a link that lands on one, and what the user added', async () => {
    await expect(
      operationFor([{ ...change('cfg/a', 'a', 'b'), protectedTarget: '.vscode/a' }]),
    ).resolves.toBe('protectedFinalDiff');
    await expect(operationFor([change('infra/a', 'a', 'b')], ['infra/'])).resolves.toBe(
      'protectedFinalDiff',
    );
  });

  it('asks about new scripts in package.json only', async () => {
    const before = '{"version":"1","scripts":{"test":"vitest"}}';
    await expect(
      operationFor([change('package.json', before, before.replace('"1"', '"2"'))]),
    ).resolves.toBe('finalDiff');
    await expect(
      operationFor([change('package.json', before, before.replace('vitest', 'evil'))]),
    ).resolves.toBe('protectedFinalDiff');
  });

  it.each(['AUTONOMOUS_SCOPED', 'AUTO_EDIT', 'ASK', 'ENTERPRISE_LOCKED'] as const)(
    'asks in %s',
    (permissionMode) => {
      expect(
        decidePermission({
          agentMode: 'AUTO',
          operation: 'protectedFinalDiff',
          permissionMode,
          sensitive: false,
          trusted: true,
        }),
      ).toEqual({ outcome: 'ask', reason: 'protectedFinalDiffRequired' });
    },
  );

  it('stays denied in an untrusted workspace', () => {
    expect(
      decidePermission({
        agentMode: 'AUTO',
        operation: 'protectedFinalDiff',
        permissionMode: 'AUTONOMOUS_SCOPED',
        sensitive: false,
        trusted: false,
      }).outcome,
    ).toBe('deny');
  });
});
