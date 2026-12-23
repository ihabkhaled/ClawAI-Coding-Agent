import { describe, expect, it } from 'vitest';

import {
  hasOwnChanges,
  isCopyablePath,
  looksSecret,
  parseWorktreeList,
  planCopies,
  shallowFirst,
} from '../../src/core/worktree-setup';
import {
  WORKTREE_COPY_MAX_FILE_BYTES,
  WORKTREE_COPY_MAX_FILES,
} from '../../src/core/worktree-setup.constants';

const file = (path: string, size = 1) => ({ path, size, modifiedMs: 1 });

describe('which paths may be copied', () => {
  it.each(['config.local', 'a/b c/d.json', 'données/é.local'])('accepts %s', (path) => {
    expect(isCopyablePath(path)).toBe(true);
  });

  it.each([
    '',
    '/etc/passwd',
    '../outside',
    'a/../../b',
    'a//b',
    'folder/',
    'C:/x',
    'a\\b',
    'name:stream',
    'line\nbreak',
    'hidden\u202Etxt',
    '.git/config',
    'sub/.GIT/hooks/pre-commit',
    '.clawai/worktrees/x/file',
    'a'.repeat(1_001),
  ])('refuses %j', (path) => {
    expect(isCopyablePath(path)).toBe(false);
  });
});

describe('which files look secret', () => {
  it.each([
    '.env',
    '.ENV',
    'apps/api/.env.production',
    'prod.env',
    'env.local',
    'certs/server.pem',
    'certs/server.KEY',
    '.aws/config',
    '.npmrc',
    'infra/main.tfvars',
    'service-account.json',
    'config/secrets.json',
  ])('treats %s as secret', (path) => {
    expect(looksSecret(path)).toBe(true);
  });

  it.each(['settings.local', 'cache/index.json', 'environment.ts', 'keyboard.json'])(
    'does not treat %s as secret',
    (path) => {
      expect(looksSecret(path)).toBe(false);
    },
  );
});

describe('the copy plan', () => {
  it('leaves secrets out until the user allows them', () => {
    const files = [file('.env'), file('a.local')];
    expect(planCopies(files, false)).toEqual({
      files: [file('a.local')],
      leftOut: [{ path: '.env', reason: 'secret' }],
    });
    expect(planCopies(files, true).files).toEqual(files);
  });

  it('bounds the size of a file, the number of files and the total', () => {
    const large = planCopies([file('big.local', WORKTREE_COPY_MAX_FILE_BYTES + 1)], false);
    expect(large.leftOut).toEqual([{ path: 'big.local', reason: 'too-large' }]);
    const many = Array.from({ length: WORKTREE_COPY_MAX_FILES + 1 }, (_, index) =>
      file(`cache/${String(index)}`),
    );
    expect(planCopies(many, false).files).toHaveLength(WORKTREE_COPY_MAX_FILES);
    const heavy = Array.from({ length: 11 }, (_, index) =>
      file(`cache/${String(index)}`, WORKTREE_COPY_MAX_FILE_BYTES),
    );
    expect(planCopies(heavy, false).leftOut).toEqual([{ path: 'cache/10', reason: 'too-many' }]);
  });

  it('puts files near the top first', () => {
    expect(shallowFirst(['a/b/c', 'z', 'a/b', 'b'])).toEqual(['b', 'z', 'a/b', 'a/b/c']);
  });
});

describe('the worktree list', () => {
  it('reads paths, branches and locks', () => {
    const output =
      'worktree /repo\nHEAD abc\nbranch refs/heads/main\n\n' +
      'worktree /wt/one two\nHEAD abc\nbranch refs/heads/clawai/one\nlocked by hand\n\n' +
      'worktree /wt/two\nHEAD abc\ndetached\n\n';
    expect(parseWorktreeList(output)).toEqual([
      { path: '/repo', branch: 'main', locked: false },
      { path: '/wt/one two', branch: 'clawai/one', locked: true },
      { path: '/wt/two', locked: false },
    ]);
  });
});

describe('work that removal would lose', () => {
  const missing = (path: string): string => `1 .D N... 120000 120000 000000 aaa bbb ${path}\0`;

  it('sees changed, staged, renamed, unmerged and new files', () => {
    expect(hasOwnChanges('', [])).toBe(false);
    expect(hasOwnChanges('1 .M N... 100644 100644 100644 a b code.ts\0', [])).toBe(true);
    expect(hasOwnChanges('2 R. N... 100644 100644 100644 a b R100 new\0old\0', [])).toBe(true);
    expect(hasOwnChanges('u UU N... 1 2 3 4 a b c code.ts\0', [])).toBe(true);
    expect(hasOwnChanges('? new file.ts\0', [])).toBe(true);
    expect(hasOwnChanges('something else\0', [])).toBe(true);
  });

  it('does not count an untracked link or what is behind it', () => {
    expect(hasOwnChanges('? modules\0', ['modules'])).toBe(false);
    expect(hasOwnChanges('? modules/a/index.js\0', ['modules'])).toBe(false);
    expect(hasOwnChanges('? modules-2/a.js\0', ['modules'])).toBe(true);
  });

  it('accepts a missing tracked file only when it was an unlinked link', () => {
    expect(hasOwnChanges(missing('linked name'), ['linked name'])).toBe(false);
    expect(hasOwnChanges(missing('code.ts'), ['linked name'])).toBe(true);
    expect(hasOwnChanges(missing('linked/code.ts'), ['linked'])).toBe(true);
  });
});
