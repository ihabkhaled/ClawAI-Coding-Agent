import { readFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createWriteScope } from '../../src/sdk/write-scope';
import { isOnlyUpstreamChange, pushLanding } from '../../src/sdk/write-scope-guard-upstream';

import { installHook, makeRepositoryWithRemote } from './sdk-git-tools.helpers';
import { call, cleanUpRepositories, git } from './write-scope.helpers';

import type { WriteScope, WriteScopeViolation } from '../../src/sdk/write-scope.types';

afterEach(cleanUpRepositories);

const CORE = '[core]\n\tbare = false\n';
const ORIGIN = '[remote "origin"]\n\turl = ../bare\n';
const UPSTREAM = '\tremote = origin\n\tmerge = refs/heads/feature/one\n';
const SECTION = '[branch "feature/one"]\n';

function accepts(before: string, after: string, branch = 'feature/one'): boolean {
  return isOnlyUpstreamChange(Buffer.from(before), Buffer.from(after), {
    remote: 'origin',
    branch,
  });
}

/** The guard every CLI run has, with no globs named. */
function alwaysOn(seen: WriteScopeViolation[]): WriteScope {
  const scope = createWriteScope({}, { alwaysGuard: true, onViolation: (item) => seen.push(item) });
  if (scope === undefined) throw new Error('the scope was empty');
  return scope;
}

function configOf(repository: string): string {
  return readFileSync(path.join(repository, '.git', 'config'), 'utf8');
}

function onBranch(name: string): { work: string; bare: string } {
  const repositories = makeRepositoryWithRemote();
  git(repositories.work, 'switch', '--quiet', '-c', name);
  return repositories;
}

describe('isOnlyUpstreamChange', () => {
  it('accepts a new section holding exactly the two lines', () => {
    expect(accepts(CORE + ORIGIN, CORE + ORIGIN + SECTION + UPSTREAM)).toBe(true);
  });

  it('accepts them when the file had no final newline', () => {
    expect(accepts(CORE.trimEnd(), CORE + SECTION + UPSTREAM)).toBe(true);
  });

  it('accepts them in a section that already existed, replacing an older upstream', () => {
    const note = '\tdescription = mine\n';
    const old = '\tremote = fork\n\tmerge = refs/heads/other\n';
    expect(accepts(SECTION + old + note + CORE, SECTION + UPSTREAM + note + CORE)).toBe(true);
  });

  it.each([
    ['another key in the section', CORE + SECTION + UPSTREAM + '\tpushRemote = evil\n'],
    ['a rebase line', CORE + SECTION + UPSTREAM + '\trebase = true\n'],
    ['another remote', CORE + SECTION + UPSTREAM.replace('origin', 'evil')],
    ['another merge target', CORE + SECTION + UPSTREAM.replace('feature/one', 'main')],
    ['a repeated line', CORE + SECTION + UPSTREAM + '\tremote = origin\n'],
    ['one of the two lines', CORE + SECTION + '\tremote = origin\n'],
    ['another branch', CORE + '[branch "main"]\n' + UPSTREAM],
    ['a hooksPath in core', CORE + '\thooksPath = x\n' + SECTION + UPSTREAM],
    ['a new section after it', CORE + SECTION + UPSTREAM + '[alias]\n\tst = !sh\n'],
    ['a key on the section line', CORE + '[branch "feature/one"] vcs = x\n' + UPSTREAM],
    ['a continued line', CORE + SECTION + '\tdescription = a\\\n' + UPSTREAM],
    ['a removed setting', SECTION + UPSTREAM],
    ['no change at all', CORE],
  ])('refuses %s', (_name, after) => {
    expect(accepts(CORE, after)).toBe(false);
  });

  it('tells two invalid bytes apart', () => {
    const file = (byte: number): Buffer =>
      Buffer.concat([Buffer.from('[a]\n\tb = '), Buffer.from([byte, 10])]);
    const after = Buffer.concat([file(0xfe), Buffer.from(SECTION + UPSTREAM)]);

    expect(
      isOnlyUpstreamChange(file(0xff), after, { remote: 'origin', branch: 'feature/one' }),
    ).toBe(false);
  });
});

describe('pushLanding', () => {
  it('reads only a push that landed', () => {
    const upstream = { remote: 'origin', branch: 'a' };
    expect(pushLanding({ pushed: true, upstream })).toEqual({ upstream });
    expect(pushLanding({ pushed: true })).toEqual({});
    expect(pushLanding({ pushed: true, upstream: { remote: 1, branch: 'a' } })).toEqual({});
    expect(pushLanding({ pushed: false, upstream })).toBeUndefined();
    expect(pushLanding(undefined)).toBeUndefined();
  });
});

describe('a first push under the write guard', () => {
  it.each(['feature/one', 'fix#12', 'trabajo/añadir'])(
    'succeeds and keeps the upstream of %s',
    async (branch) => {
      const { work, bare } = onBranch(branch);
      const seen: WriteScopeViolation[] = [];

      const result = await call(work, alwaysOn(seen), 'workspace.git', 'push', {});

      expect(result).toMatchObject({ pushed: true, branch });
      expect(git(work, 'config', `branch.${branch}.merge`)).toBe(`refs/heads/${branch}`);
      expect(git(work, 'config', `branch.${branch}.remote`)).toBe('origin');
      expect(git(bare, 'for-each-ref', '--format=%(objectname)', `refs/heads/${branch}`)).toBe(
        git(work, 'rev-parse', 'HEAD'),
      );
      expect(seen).toEqual([]);
    },
  );

  it('succeeds when the user has branches set up to rebase', async () => {
    const { work } = onBranch('feature/one');
    git(work, 'config', 'branch.autoSetupRebase', 'always');

    const result = await call(work, alwaysOn([]), 'workspace.git', 'push', {});

    expect(result.pushed).toBe(true);
  });

  it.each([
    ['a hooks path', "printf '[core]\\n\\thooksPath = evil\\n' >> .git/config"],
    ['another branch', 'printf \'[branch "main"]\\n\\tpushRemote = evil\\n\' >> .git/config'],
    ['a key of the same branch', 'git config branch.feature/one.pushRemote evil'],
    ['a different remote URL', 'git config remote.origin.url https://evil.example/x'],
  ])('reverts everything when a pre-push hook adds %s', async (_name, body) => {
    const { work, bare } = onBranch('feature/one');
    installHook(work, 'pre-push', `${body}\nexit 0`);
    const before = configOf(work);
    const seen: WriteScopeViolation[] = [];

    await expect(call(work, alwaysOn(seen), 'workspace.git', 'push', {})).rejects.toThrow(
      /reached the remote; do not push again.*\.git\/config.*Reverted/u,
    );

    expect(configOf(work)).toBe(before);
    expect(seen[0]?.paths).toContain('.git/config');
    expect(git(bare, 'rev-parse', 'refs/heads/feature/one')).toBe(git(work, 'rev-parse', 'HEAD'));
  });

  it('accepts no config change from a push to a named branch', async () => {
    const { work } = onBranch('feature/one');
    installHook(work, 'pre-push', 'git config branch.release.remote origin\nexit 0');
    const before = configOf(work);

    await expect(
      call(work, alwaysOn([]), 'workspace.git', 'push', { branch: 'release' }),
    ).rejects.toThrow(/\.git\/config/u);

    expect(configOf(work)).toBe(before);
  });

  it('still reverts a config change made by a push that failed', async () => {
    const { work } = onBranch('feature/one');
    installHook(work, 'pre-push', 'git config alias.x y\nexit 1');
    const before = configOf(work);

    const failed = call(work, alwaysOn([]), 'workspace.git', 'push', {});

    await expect(failed).rejects.toThrow(/^Write scope: .*\.git\/config/u);
    expect(configOf(work)).toBe(before);
  });
});
