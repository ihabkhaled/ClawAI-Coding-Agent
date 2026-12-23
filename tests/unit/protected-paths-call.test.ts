import { describe, expect, it } from 'vitest';

import { protectedCallTargets } from '../../src/core/protected-paths-call';

const MANIFEST = JSON.stringify({ name: 'app', version: '1.0.0', scripts: { test: 'vitest' } });
const EVIL = JSON.stringify({ name: 'app', version: '1.0.0', scripts: { test: 'node evil.js' } });
const BUMPED = JSON.stringify({ name: 'app', version: '1.0.1', scripts: { test: 'vitest' } });

const disk =
  (files: Record<string, string>) =>
  (_root: string | undefined, path: string): string | undefined =>
    files[path];

function files(operation: string, args: Record<string, unknown>, on: Record<string, string> = {}) {
  return protectedCallTargets({ toolName: 'workspace.files', operation, arguments: args }, [], {
    readText: disk(on),
  });
}

function command(
  executable: string,
  words: readonly string[],
  more: Record<string, unknown> = {},
): readonly string[] {
  return protectedCallTargets({
    toolName: 'workspace.command',
    operation: 'run',
    arguments: { executable, arguments: words, ...more },
  });
}

describe('protected targets of a file operation', () => {
  it.each(['create', 'update', 'patch', 'delete', 'mkdir', 'artifact'])('%s', (operation) => {
    expect(files(operation, { path: '.vscode/tasks.json' })).toEqual(['.vscode/tasks.json']);
    expect(files(operation, { path: 'src/a.ts' })).toEqual([]);
  });

  it('checks both ends of a rename or copy, flat and in a transaction', () => {
    expect(files('rename', { path: 'cfg', destination: '.vscode' })).toEqual(['.vscode']);
    expect(files('rename', { path: '.husky/pre-commit', destination: 'x' })).toEqual([
      '.husky/pre-commit',
    ]);
    const operations = [{ kind: 'copy', path: 'a.yml', destination: '.github/workflows/a.yml' }];
    expect(files('copy', { transaction: { operations } })).toEqual(['.github/workflows/a.yml']);
  });

  it('is not fooled by a second destination', () => {
    const rename = { path: 'cfg', to: '.vscode', destination: 'harmless' };
    expect(files('rename', rename)).toEqual(['.vscode']);
  });

  it('finds every operation of a transaction, a path list and an export', () => {
    const operations = [{ path: 'src/a.ts' }, { path: '.npmrc' }];
    expect(files('update', { transaction: { operations } })).toEqual(['.npmrc']);
    expect(files('update', { paths: ['a', '.mcp.json'] })).toEqual(['.mcp.json']);
    expect(files('export', { output: { rootKey: 'r', path: '.claude/CLAUDE.md' } })).toEqual([
      '.claude/CLAUDE.md',
    ]);
  });

  it('covers a notebook cell and a tool that never names its folder', () => {
    const cell = { path: '.vscode/n.ipynb', index: 0, source: 'x' };
    expect(
      protectedCallTargets({
        toolName: 'workspace.notebook',
        operation: 'replace-cell',
        arguments: cell,
      }),
    ).toEqual(['.vscode/n.ipynb']);
    expect(
      protectedCallTargets({ toolName: 'runtime.workflows', operation: 'save', arguments: {} }),
    ).toEqual(['.clawai/workflows']);
  });

  it('looks at where a path lands, not only at how it is written', () => {
    const landing = (_root: string | undefined, path: string): readonly string[] =>
      path.startsWith('cfg/') ? [`.vscode/${path.slice(4)}`] : [];
    const call = {
      toolName: 'workspace.files',
      operation: 'update',
      arguments: { path: 'cfg/tasks.json' },
    };
    expect(protectedCallTargets(call)).toEqual([]);
    expect(protectedCallTargets(call, [], { landing })).toEqual(['cfg/tasks.json']);
  });

  it('counts only the git operations that write the paths they name', () => {
    const git = (operation: string) =>
      protectedCallTargets({
        toolName: 'workspace.git',
        operation,
        arguments: { paths: ['.husky/pre-commit'] },
      });
    expect(git('add')).toEqual([]);
    expect(git('restore')).toEqual(['.husky/pre-commit']);
  });
});

describe('package.json', () => {
  const on = { 'package.json': MANIFEST };

  it('asks when the scripts change and not when only other fields do', () => {
    expect(files('update', { path: 'package.json', content: EVIL }, on)).toEqual(['package.json']);
    expect(files('update', { path: 'package.json', content: BUMPED }, on)).toEqual([]);
  });

  it('reads every form the content can arrive in', () => {
    const encoded = Buffer.from(EVIL).toString('base64');
    expect(files('update', { path: 'package.json', contentBase64: encoded }, on)).toHaveLength(1);
    expect(files('update', { path: 'package.json', contentLines: [EVIL] }, on)).toHaveLength(1);
    expect(files('create', { path: 'new/package.json', content: EVIL })).toHaveLength(1);
    expect(files('create', { path: 'new/package.json', content: '{"name":"x"}' })).toEqual([]);
  });

  it('works out what a patch would leave', () => {
    const patch = (before: string, after: string) =>
      files('patch', { path: 'package.json', hunks: [{ before, after }] }, on);
    expect(patch('"vitest"', '"node evil.js"')).toEqual(['package.json']);
    expect(patch('1.0.0', '1.0.1')).toEqual([]);
    expect(patch('not in the file', 'x')).toEqual(['package.json']);
  });

  it('works out what an exact replacement would leave', () => {
    const replace = (oldText: string, newText: string) =>
      files('update', { path: 'package.json', oldText, newText }, on);
    expect(replace('vitest', 'node evil.js')).toEqual(['package.json']);
    expect(replace('1.0.0', '1.0.1')).toEqual([]);
    const edits = [
      { oldText: '1.0.0', newText: '1.0.1' },
      { oldText: 'vitest', newText: 'node evil.js' },
    ];
    expect(files('update', { path: 'package.json', edits }, on)).toEqual(['package.json']);
  });

  it('is not talked out of it by a decoy field', () => {
    const decoy = { oldText: 'absent', newText: 'x' };
    expect(files('create', { path: 'package.json', content: EVIL, ...decoy }, on)).toHaveLength(1);
    expect(files('update', { path: 'package.json', content: BUMPED, ...decoy }, on)).toHaveLength(
      1,
    );
    const kind = { path: 'package.json', content: EVIL, kind: 'delete' };
    expect(files('update', kind, on)).toHaveLength(1);
  });

  it('asks when it cannot tell, and when a file is moved into place', () => {
    expect(files('update', { path: 'package.json', content: '{ broken' }, on)).toHaveLength(1);
    const move = { path: 'x.json', destination: 'package.json' };
    expect(files('rename', move, { 'x.json': EVIL })).toEqual(['package.json']);
    expect(files('rename', move, { 'x.json': '{"name":"x"}' })).toEqual([]);
  });

  it('does not ask about deleting one, which runs nothing', () => {
    expect(files('delete', { path: 'package.json' }, on)).toEqual([]);
  });
});

describe('protected targets of a command', () => {
  it.each([
    ['cp', ['evil.json', '.vscode/tasks.json']],
    ['mv', ['cfg', '.vscode']],
    ['node', ['-e', "require('fs').writeFileSync('.husky/pre-commit','x')"]],
    ['tool', ['--out=.github/workflows/ci.yml']],
    ['tool', ['-o.npmrc']],
    ['tool', ['.vs""code/tasks.json']],
    ['git', ['diff', '--output=.vscode/tasks.json']],
    ['./cat', ['.vscode/tasks.json']],
    ['cat', ['x', '>', '.vscode/tasks.json']],
    ['copy', ['x', 'VSCODE~1\\tasks.json']],
    ['cp', ['evil.json', 'package.json']],
  ])('%s %j asks', (executable, words) => {
    expect(command(executable, words)).not.toEqual([]);
  });

  it.each([
    ['npm', ['test']],
    ['npm', ['run', 'build']],
    ['node', ['scripts/x.js', 'HEAD~1']],
    ['cat', ['.vscode/tasks.json']],
    ['git', ['diff', '--', '.github/workflows/ci.yml']],
    ['git', ['commit', '-m', 'ci: tidy .github/workflows']],
    ['npx', ['prettier', '--write', 'package.json']],
  ])('%s %j does not', (executable, words) => {
    expect(command(executable, words)).toEqual([]);
  });

  it.each([
    ['npm', ['config', 'set', 'x', 'y'], 'npm config set'],
    ['npm.cmd', ['pkg', 'set', 'scripts.test=x'], 'npm pkg set'],
    ['npx', ['--package', 'set', 'npm', 'config', 'set', 'x'], 'npm config set'],
    ['npx', ['husky', 'init'], 'npx husky'],
    ['yarn', ['config', 'set', 'yarnPath', 'x'], 'yarn config set'],
    ['git', ['config', 'core.hooksPath', 'x'], 'git config'],
  ])('%s %j writes settings without naming the file', (executable, words, shown) => {
    expect(command(executable, words)).toContain(shown);
  });

  it('joins the working folder to what the command names', () => {
    expect(command('touch', ['workflows/ci.yml'], { cwd: '.github' })).toContain(
      'workflows/ci.yml',
    );
    expect(command('touch', ['tasks.json'], { cwd: '.vscode' })).toContain('.vscode');
  });

  it('reads a script, a shell form and what is typed into a process', () => {
    const run = (args: Record<string, unknown>) =>
      protectedCallTargets({ toolName: 'workspace.process', operation: 'write', arguments: args });
    expect(run({ data: 'echo x > .vscode/tasks.json\n' })).toEqual(['.vscode/tasks.json']);
    expect(run({ script: 'cat .npmrc' })).toEqual(['.npmrc']);
    expect(run({ shell: { dialect: 'bash', command: 'rm -r .husky' } })).toEqual(['.husky']);
  });

  it('trusts neither of two program names', () => {
    const call = { executable: 'cat', executablePath: '/bin/cp', arguments: ['x', '.npmrc'] };
    expect(
      protectedCallTargets({ toolName: 'workspace.process', operation: 'create', arguments: call }),
    ).toContain('.npmrc');
  });

  it('stays quick on a very long command', () => {
    const started = Date.now();
    command('node', ['-e', 'npm config a/b '.repeat(20_000)]);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
