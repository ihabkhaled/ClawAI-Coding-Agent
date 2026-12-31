import { describe, expect, it, vi } from 'vitest';

import { decidePermission } from '../../src/core/permission-policy';
import { confirmSafeEdits } from '../../src/services/safe-edit-confirmation';

import type { EditPreview } from '../../src/services/safe-edit-service';
import type { SessionControlPort } from '../../src/services/session-control.types';

/** The older edit path: the confirmation names the operation, the policy answers it. */
async function outcomeInBypass(previews: EditPreview[]): Promise<string | undefined> {
  let outcome: string | undefined;
  const authorize = vi.fn<SessionControlPort['authorize']>(async (operation) => {
    outcome = decidePermission({
      agentMode: 'AUTO',
      operation,
      permissionMode: 'BYPASS_PERMISSIONS',
      sensitive: false,
      trusted: true,
    }).outcome;
    return true;
  });
  const session: SessionControlPort = {
    authorize,
    isPlanMode: () => false,
    preparePrompt: (content) => content,
  };
  await confirmSafeEdits({ stage: () => 'id' }, session, previews, 'Edit');
  return outcome;
}

const change = (path: string, after: string | null, rootKey?: string): EditPreview => ({
  path,
  before: 'old',
  after,
  ...(rootKey === undefined ? {} : { rootKey }),
});

describe('Bypass asks before a delete on the older edit path', () => {
  it.each([
    ['an ordinary file', [change('src/a.ts', null)]],
    ['one file among edits', [change('src/a.ts', 'new'), change('src/b.ts', null)]],
    ['a protected file', [change('.husky/pre-commit', null)]],
    ['a file in another folder', [change('a.txt', null, 'other')]],
  ])('%s', async (_name, previews) => {
    await expect(outcomeInBypass(previews)).resolves.toBe('ask');
  });

  it.each([
    ['an ordinary edit', [change('src/a.ts', 'new')]],
    ['a protected edit', [change('.husky/pre-commit', 'new')]],
    ['an edit in another folder', [change('a.txt', 'new', 'other')]],
  ])('still does not ask for %s', async (_name, previews) => {
    await expect(outcomeInBypass(previews)).resolves.toBe('allow');
  });
});
