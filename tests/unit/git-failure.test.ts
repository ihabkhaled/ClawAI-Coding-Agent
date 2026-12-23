import { describe, expect, it } from 'vitest';

import { GitOperationError, gitFailureCause } from '../../src/core/git-failure';
import { GIT_FAILURE_FIXES } from '../../src/core/git-failure.constants';

import type { FailedGitRun } from '../../src/core/git-failure.types';

function run(overrides: Partial<FailedGitRun>): FailedGitRun {
  return { exitCode: 1, stdout: '', stderr: '', timedOut: false, ...overrides };
}

describe('gitFailureCause', () => {
  it.each<[string, string, Partial<FailedGitRun>, string]>([
    ['a commit hook', 'commit', { stderr: 'eslint: 3 errors' }, 'hook'],
    [
      'a hook that prints git-like lines',
      'commit',
      { stderr: 'nothing to commit\n ! [rejected]' },
      'hook',
    ],
    [
      'an empty commit',
      'commit',
      { stdout: 'nothing to commit, working tree clean' },
      'nothing-to-commit',
    ],
    [
      'no identity',
      'commit',
      { exitCode: 128, stderr: '*** Please tell me who you are.' },
      'missing-identity',
    ],
    [
      'a pre-push hook',
      'push',
      { stderr: "tests red\nerror: failed to push some refs to 'origin'" },
      'hook',
    ],
    [
      'a branch behind the remote',
      'push',
      {
        stderr:
          ' ! [rejected]        HEAD -> main (fetch first)\nerror: failed to push some refs to x',
      },
      'non-fast-forward',
    ],
    [
      'a protected branch',
      'push',
      {
        stderr:
          ' ! [remote rejected] HEAD -> main (pre-receive hook declined)\nerror: failed to push some refs to x',
      },
      'gate',
    ],
    [
      'a missing ref',
      'push',
      {
        stderr: 'error: src refspec nope does not match any\nerror: failed to push some refs to x',
      },
      'unknown',
    ],
    [
      'bad credentials',
      'push',
      { exitCode: 128, stderr: "fatal: Authentication failed for 'https://x/'" },
      'authentication',
    ],
    ['a conflict', 'merge', { stdout: 'CONFLICT (content): Merge conflict in a.txt' }, 'conflict'],
    [
      'a merge hook',
      'merge',
      { stderr: "Not committing merge; use 'git commit' to complete the merge." },
      'hook',
    ],
    [
      'a dirty tree',
      'merge',
      {
        stderr:
          'error: Your local changes to the following files would be overwritten by merge:\n\ta.txt',
      },
      'local-changes',
    ],
    [
      'a pull that cannot fast-forward',
      'pull',
      { exitCode: 128, stderr: 'fatal: Not possible to fast-forward, aborting.' },
      'non-fast-forward',
    ],
    ['a hook that ran too long', 'commit', { exitCode: -1, timedOut: true }, 'timeout'],
    ['anything else', 'merge', { exitCode: 128, stderr: 'fatal: bad object' }, 'unknown'],
  ])('names %s', (_name, operation, overrides, kind) => {
    expect(gitFailureCause(operation, run(overrides)).kind).toBe(kind);
  });

  it('keeps the last lines, without colour codes and without credentials', () => {
    const esc = String.fromCharCode(27);
    const noise = Array.from({ length: 50 }, (_, index) => `line ${String(index)}`).join('\n');
    const address = ['https://user', 'placeholder@host.example/repo'].join(':');
    const cause = gitFailureCause(
      'commit',
      run({
        stderr: `${noise}\nremote ${address}\n${esc}[31mlast${esc}[0m\n`,
      }),
    );

    expect(cause.lastLines.split('\n')).toHaveLength(20);
    expect(cause.lastLines.endsWith('\nlast')).toBe(true);
    expect(cause.lastLines).not.toContain('line 0\n');
    expect(cause.lastLines).not.toContain('placeholder');
  });

  it('bounds one endless line', () => {
    expect(gitFailureCause('commit', run({ stderr: 'x '.repeat(9000) })).lastLines.length).toBe(
      1000,
    );
  });

  it('never suggests a bypass', () => {
    for (const fix of Object.values(GIT_FAILURE_FIXES)) {
      expect(fix).not.toMatch(/--no-verify|--force|hooksPath|HUSKY/iu);
    }
  });

  it('puts the cause, the fix and the last lines in the error the model reads', () => {
    const failure = gitFailureCause('commit', run({ stderr: 'lint failed' }));
    const error = new GitOperationError('commit', failure);

    expect(error.failure).toBe(failure);
    expect(error.message).toContain('cause: hook');
    expect(error.message).toContain(failure.usualFix);
    expect(error.message).toContain('lint failed');
    // the dispatcher shows the model at most 1,500 characters of a failure
    const longest = gitFailureCause('commit', run({ stderr: 'y '.repeat(9000), timedOut: true }));
    expect(new GitOperationError('cherry-pick', longest).message.length).toBeLessThan(1500);
  });
});
