import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const runCommandSpec = vi.hoisted(() => vi.fn());

vi.mock('../../src/infrastructure/bounded-command-runner', () => ({ runCommandSpec }));

import { GitAgentService } from '../../src/services/git-agent-service';

const folder = path.resolve('/work/repo');
const ok = { stdout: '', stderr: '', exitCode: 0, cancelled: false, timedOut: false };

type Answer = Partial<typeof ok> & { readonly truncated?: boolean };

/** Answers each Git call by its subcommand, whatever `-c` options come before it. */
function answering(answers: Readonly<Record<string, Answer>>): void {
  runCommandSpec.mockImplementation(async (spec: { arguments: string[] }) => {
    const name = Object.keys(answers).find((key) => spec.arguments.includes(key));
    return { ...ok, truncated: false, ...(name === undefined ? {} : answers[name]) };
  });
}

function calls(): string[][] {
  return (runCommandSpec.mock.calls as [{ arguments: string[] }][]).map(([spec]) => spec.arguments);
}

function service(): GitAgentService {
  const files = { workspaceRootUri: vi.fn(() => ({ fsPath: folder })) };
  return new GitAgentService(
    files as never,
    vi.fn(async () => true),
  );
}

describe('GitAgentService.readCommitChange', () => {
  beforeEach(() => {
    runCommandSpec.mockReset();
  });

  it('reads the staged diff, the subjects and the commitlint file', async () => {
    answering({
      diff: { stdout: 'the diff' },
      log: { stdout: 'fix: a\nfeat: b\n' },
      'ls-files': { stdout: 'package.json\0commitlint.config.js\0' },
      'cat-file': { stdout: 'module.exports = {}' },
    });

    await expect(service().readCommitChange('workspace-1', folder, 'staged')).resolves.toEqual({
      diff: 'the diff',
      status: '',
      truncated: false,
      subjects: ['fix: a', 'feat: b'],
      rules: 'module.exports = {}',
    });
    expect(calls().find((call) => call.includes('diff'))).toContain('--cached');
    expect(calls()).toContainEqual(['cat-file', 'blob', ':commitlint.config.js']);
  });

  it('only ever reads', async () => {
    answering({});

    await service().readCommitChange('workspace-1', folder, 'staged');
    await service().readCommitChange('workspace-1', folder, 'working-tree');

    const reads = ['diff', 'status', 'log', 'ls-files', 'cat-file'];
    for (const call of calls()) {
      const subcommand = call[0] === '-c' ? call[2] : call[0];
      expect(reads).toContain(subcommand);
    }
  });

  it('reads new files too when the change is not staged', async () => {
    answering({ status: { stdout: '? new.ts\n' } });

    const change = await service().readCommitChange('workspace-1', folder, 'working-tree');

    expect(change.status).toBe('? new.ts\n');
    expect(calls().find((call) => call.includes('diff'))).not.toContain('--cached');
  });

  it('takes only the commitlint block of a package file', async () => {
    answering({
      'ls-files': { stdout: 'package.json\0' },
      'cat-file': { stdout: '{"name":"private-name","commitlint":{"extends":["x"]}}' },
    });

    const { rules } = await service().readCommitChange('workspace-1', folder, 'staged');

    expect(rules).toContain('extends');
    expect(rules).not.toContain('private-name');
  });

  it.each(['{"name":"a"}', 'not json', 'null'])(
    'has no rules in a package file %j',
    async (stdout) => {
      answering({ 'ls-files': { stdout: 'package.json\0' }, 'cat-file': { stdout } });

      const change = await service().readCommitChange('workspace-1', folder, 'staged');

      expect(change).not.toHaveProperty('rules');
    },
  );

  it('works in a repository with no commit', async () => {
    answering({ diff: { stdout: 'd' }, log: { exitCode: 128, stderr: 'no commits yet' } });

    const change = await service().readCommitChange('workspace-1', folder, 'staged');

    expect(change.subjects).toEqual([]);
  });

  it('says when the diff was cut, and fails when it could not be read', async () => {
    answering({ diff: { stdout: 'd', truncated: true } });
    await expect(
      service().readCommitChange('workspace-1', folder, 'staged'),
    ).resolves.toMatchObject({ truncated: true });

    answering({ diff: { exitCode: 128, stderr: 'fatal: broken index' } });
    await expect(service().readCommitChange('workspace-1', folder, 'staged')).rejects.toThrow(
      'fatal: broken index',
    );
  });

  it('runs in a nested or an enclosing repository, and in no other', async () => {
    answering({});
    const nested = path.join(folder, 'packages', 'one');

    await service().readCommitChange('workspace-1', nested, 'staged');
    expect(runCommandSpec.mock.calls[0]?.[1]).toBe(nested);
    await service().readCommitChange('workspace-1', path.dirname(folder), 'staged');

    runCommandSpec.mockClear();
    await expect(
      service().readCommitChange('workspace-1', `${folder}-other`, 'staged'),
    ).rejects.toThrow('not part of this workspace');
    expect(runCommandSpec).not.toHaveBeenCalled();
  });
});
