import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { listKnowledgeFiles } from '../../src/sdk/knowledge-files';
import { resolveKnowledgePath } from '../../src/sdk/knowledge-read';
import { executeWorkspaceTool } from '../../src/sdk/workspace-tool-executor';

import type { ToolLimits } from '../../src/headless/headless-main.types';

let workspace = '';

function limits(extra: Partial<ToolLimits> = {}): ToolLimits {
  return { workspace, allowedExecutables: [], ...extra };
}

function put(relative: string, text: string): void {
  const target = path.join(workspace, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text, 'utf8');
}

function run(operation: string, args: Record<string, unknown>, extra: Partial<ToolLimits> = {}) {
  return executeWorkspaceTool(
    { toolName: 'workspace.file', operation, arguments: args },
    limits(extra),
  );
}

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'clawai-private-'));
  put('.clawai/ignore', 'private/\n*.pem\n');
  put('private/notes.txt', 'the launch code is swordfish');
  put('keys/server.pem', 'swordfish pem');
  put('src/index.ts', 'export const open = "swordfish";\n');
  put('.cursorignore', 'cursor-only.txt\n');
  put('cursor-only.txt', 'swordfish cursor');
  put('packages/a/.aiexclude', 'inner.txt\n');
  put('packages/a/inner.txt', 'swordfish inner');
  put('packages/b/inner.txt', 'swordfish outside the list');
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

describe('private files in the SDK tools', () => {
  it('refuses to read a private file and names the list, never the content', () => {
    expect(() => run('read', { path: 'private/notes.txt' })).toThrow(
      /excluded by \.clawai\/ignore/u,
    );
    try {
      run('read', { path: 'private/notes.txt' });
    } catch (error: unknown) {
      expect(String(error)).not.toContain('swordfish');
    }
  });

  it.each(['.cursorignore', '.aiexclude', '.codeiumignore', '.clineignore', '.geminiignore'])(
    'honours %s',
    (fileName) => {
      put(fileName, 'listed.txt\n');
      put('listed.txt', 'swordfish listed');
      expect(() => run('read', { path: 'listed.txt' })).toThrow(
        new RegExp(fileName.replace('.', '\\.'), 'u'),
      );
    },
  );

  it('reads a normal file', () => {
    expect(run('read', { path: 'src/index.ts' })).toMatchObject({ path: 'src/index.ts' });
  });

  it('counts a list of a folder only below that folder', () => {
    expect(() => run('read', { path: 'packages/a/inner.txt' })).toThrow(
      /packages\/a\/\.aiexclude/u,
    );
    expect(run('read', { path: 'packages/b/inner.txt' })).toMatchObject({
      path: 'packages/b/inner.txt',
    });
  });

  it('refuses stat, create, update, delete and rename of a private file', () => {
    expect(() => run('stat', { path: 'private/notes.txt' })).toThrow(/excluded/u);
    expect(() => run('create', { path: 'private/new.txt', content: 'x' })).toThrow(/excluded/u);
    expect(() =>
      run('update', { path: 'keys/server.pem', oldText: 'swordfish', newText: 'x' }),
    ).toThrow(/excluded/u);
    expect(() => run('delete', { path: 'keys/server.pem' })).toThrow(/excluded/u);
    expect(() => run('rename', { path: 'src/index.ts', to: 'private/index.ts' })).toThrow(
      /excluded/u,
    );
    expect(() => run('rename', { path: 'private/notes.txt', to: 'out.txt' })).toThrow(/excluded/u);
  });

  it('leaves private names out of list, glob and search', async () => {
    const listed = JSON.stringify(run('list', { path: '', recursive: true }));
    expect(listed).toContain('src/index.ts');
    expect(listed).not.toContain('notes.txt');
    expect(listed).not.toContain('server.pem');
    const globbed = JSON.stringify(await run('glob', { pattern: '**/*' }));
    expect(globbed).toContain('src/index.ts');
    expect(globbed).not.toContain('server.pem');
    expect(globbed).not.toContain('cursor-only');
    const found = JSON.stringify(await run('search', { query: 'swordfish' }));
    expect(found).toContain('src/index.ts');
    expect(found).not.toContain('private/notes.txt');
    expect(found).not.toContain('server.pem');
    expect(found).not.toContain('packages/a/inner.txt');
  });

  it('is not got around by dots, letter case, separators or a link', () => {
    expect(() => run('read', { path: 'src/../private/notes.txt' })).toThrow(/excluded/u);
    expect(() => run('read', { path: 'PRIVATE/notes.txt' })).toThrow();
    expect(() => run('read', { path: 'private\\notes.txt' })).toThrow();
    try {
      symlinkSync(path.join(workspace, 'private'), path.join(workspace, 'shortcut'), 'junction');
    } catch {
      return;
    }
    expect(() => run('read', { path: 'shortcut/notes.txt' })).toThrow(/excluded|symbolic/u);
  });

  it('honours the user setting', () => {
    put('docs/plan.md', 'swordfish plan');
    expect(() => run('read', { path: 'docs/plan.md' }, { privateExclude: ['docs/**'] })).toThrow(
      /clawAI\.exclude setting/u,
    );
    expect(run('read', { path: 'docs/plan.md' })).toMatchObject({ path: 'docs/plan.md' });
  });

  it('refuses everything when a list cannot be used', () => {
    writeFileSync(path.join(workspace, '.clineignore'), new Uint8Array([0x61, 0, 0x62]));
    expect(() => run('read', { path: 'src/index.ts' })).toThrow(/could not be used/u);
  });

  it('keeps a private markdown file out of the knowledge tool', () => {
    put('docs/guide.md', '# Guide\n');
    put('private/plan.md', '# Secret plan\n');
    const listed = listKnowledgeFiles(workspace).files.map((file) => file.path);
    expect(listed).toContain('docs/guide.md');
    expect(listed).not.toContain('private/plan.md');
    expect(() => resolveKnowledgePath(workspace, 'private/plan.md')).toThrow(/excluded by/u);
    expect(resolveKnowledgePath(workspace, 'docs/guide.md')).toBe('docs/guide.md');
  });
});
