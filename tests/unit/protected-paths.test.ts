import { describe, expect, it } from 'vitest';

import {
  isPackageManifest,
  isProtectedPath,
  protectedPathListSchema,
} from '../../src/core/protected-paths';

describe('isProtectedPath', () => {
  it.each([
    '.vscode/tasks.json',
    'packages/app/.vscode/settings.json',
    '.devcontainer/devcontainer.json',
    '.devcontainer.json',
    '.husky/pre-commit',
    '.githooks/pre-push',
    '.git/hooks/pre-commit',
    '.github/workflows/ci.yml',
    '.github/actions/setup/action.yml',
    '.gitlab-ci.yml',
    '.circleci/config.yml',
    'Jenkinsfile',
    '.clawai/policies/policy.json',
    '.mcp.json',
    '.gitattributes',
    '.gitmodules',
    '.npmrc',
    '.yarnrc',
    '.yarnrc.yml',
    '.yarn/plugins/evil.cjs',
    '.pnpmfile.cjs',
    'pnpm-workspace.yaml',
    '.cursor/mcp.json',
    '.claude/settings.json',
    'lefthook.yml',
    'team.code-workspace',
    '.cursorignore',
    'packages/a/.AIEXCLUDE',
    '.codeiumignore',
    '.clineignore',
    '.geminiignore',
    '.clawai/ignore',
  ])('protects %s', (path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it.each([
    'src/app.ts',
    'vscode/settings.json',
    '.vscode-notes.md',
    '.gitignore',
    '.github/ISSUE_TEMPLATE/bug.md',
    '.github/dependabot.yml',
    'docs/workflows/ci.yml',
    'package.json',
    // Ordinary source: it runs only when somebody runs it, like any script. Users can add it.
    'Makefile',
    '',
    '.',
  ])('leaves %j alone', (path) => {
    expect(isProtectedPath(path)).toBe(false);
  });

  it.each([
    ['letter case', '.VSCode/Tasks.JSON'],
    ['a parent step', 'src/../.vscode/tasks.json'],
    ['a parent step inside the folder', '.github/x/../workflows/ci.yml'],
    ['a step back out, which a link can turn around', '.vscode/../src/a.ts'],
    ['backslashes', '.github\\workflows\\ci.yml'],
    ['doubled separators and dots', './/.vscode/./tasks.json'],
    ['a trailing dot', '.vscode./tasks.json'],
    ['a trailing space', '.vscode /tasks.json'],
    ['a file stream', '.npmrc::$DATA'],
    ['a folder stream', '.vscode::$INDEX_ALLOCATION/tasks.json'],
    ['a short folder name', 'VSCODE~1/tasks.json'],
    ['a short file name', 'MCP~1.JSO'],
    ['a hashed short name', 'VS1A2B~1/tasks.json'],
    ['an invisible character', '.vs\u200dcode/tasks.json'],
    ['a full-width letter', '.\uFF56scode/tasks.json'],
    ['the long s, which some disks read as s', '.v\u017Fcode/tasks.json'],
    ['an absolute path', 'C:\\work\\repo\\.vscode\\tasks.json'],
  ])('sees through %s', (_name, path) => {
    expect(isProtectedPath(path)).toBe(true);
  });

  it('protects the folder itself and the way into it, which a rename or a link could plant', () => {
    expect(isProtectedPath('.vscode')).toBe(true);
    expect(isProtectedPath('.github')).toBe(true);
    expect(isProtectedPath('.github/workflows')).toBe(true);
  });

  it('does not take a git revision for a short name when reading a command', () => {
    expect(isProtectedPath('HEAD~1', [], 'likely')).toBe(false);
    expect(isProtectedPath('main~2', [], 'likely')).toBe(false);
    expect(isProtectedPath('GITHUB~1/WORKFL~1/ci.yml', [], 'likely')).toBe(true);
  });
});

describe('the user additions', () => {
  it.each([
    ['infra/', 'infra/prod/main.tf'],
    ['infra', 'packages/infra/main.tf'],
    ['*.tf', 'deep/down/main.TF'],
    ['deploy/prod', 'deploy/prod/run.sh'],
    ['**/secrets.yaml', 'secrets.yaml'],
    ['./ops/run.sh', 'ops/run.sh'],
  ])('%s adds %s', (pattern, path) => {
    expect(isProtectedPath(path)).toBe(false);
    expect(isProtectedPath(path, [pattern])).toBe(true);
  });

  it('cannot take anything off the built-in list', () => {
    for (const extra of [['!.vscode'], ['!**'], ['-.vscode/'], ['']]) {
      expect(isProtectedPath('.vscode/tasks.json', extra)).toBe(true);
      expect(isProtectedPath('src/app.ts', extra)).toBe(false);
    }
  });

  it('drops an unusable entry and keeps the others', () => {
    expect(protectedPathListSchema.parse(['infra/', 7, null, '  ', 'x'.repeat(501)])).toEqual([
      'infra/',
    ]);
    expect(protectedPathListSchema.safeParse('infra/').success).toBe(false);
  });
});

describe('isPackageManifest', () => {
  it('knows the manifest in any spelling and nothing else', () => {
    expect(isPackageManifest('package.json')).toBe(true);
    expect(isPackageManifest('apps\\web\\PACKAGE.json.')).toBe(true);
    expect(isPackageManifest('package-lock.json')).toBe(false);
    expect(isPackageManifest('package.json/x')).toBe(false);
  });
});
