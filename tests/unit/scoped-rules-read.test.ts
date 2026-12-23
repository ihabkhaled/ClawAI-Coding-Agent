import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ScopedRuleLibrary } from '../../src/sdk/scoped-rules-read';
import {
  SCOPED_RULE_MAX_BYTES,
  SCOPED_RULES_MAX_FILES,
} from '../../src/sdk/scoped-rules.constants';

import type { ScopedRuleFile } from '../../src/sdk/scoped-rules.types';

let workspace = '';
let outside = '';

function put(relative: string, content: string | Uint8Array): void {
  const target = path.join(workspace, ...relative.split('/'));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function paths(rules: readonly ScopedRuleFile[]): string[] {
  return rules.map((entry) => entry.path);
}

function find(rules: readonly ScopedRuleFile[], relative: string): ScopedRuleFile | undefined {
  return rules.find((entry) => entry.path === relative);
}

/** Making a link needs a privilege on some machines; a test that cannot make one has nothing to prove. */
function link(target: string, at: string, kind: 'file' | 'dir'): boolean {
  const place = path.join(workspace, ...at.split('/'));
  mkdirSync(path.dirname(place), { recursive: true });
  try {
    symlinkSync(target, place, kind === 'dir' ? 'junction' : 'file');
    return true;
  } catch {
    return false;
  }
}

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'clawai-rules-ws-'));
  outside = mkdtempSync(path.join(tmpdir(), 'clawai-rules-out-'));
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

describe('ScopedRuleLibrary: finding rule files', () => {
  it('reads every supported format at the top of the workspace', () => {
    put('.clawai/rules/style.md', '---\npaths: src/**\n---\nStyle');
    put('.cursor/rules/ts.mdc', '---\nglobs: "**/*.ts"\n---\nTs');
    put('.cursor/rules/deep/more.mdc', '---\nalwaysApply: true\n---\nDeep');
    put('.clinerules/a.md', 'Cline');
    put('.github/instructions/py.instructions.md', '---\napplyTo: "**/*.py"\n---\nPy');
    put('.windsurf/rules/w.md', 'Wind');
    put('.cline/rules/c.md', 'Cline folder');
    put('.devin/rules/d.md', 'Devin');
    put('notes.txt', 'ignored');
    const rules = new ScopedRuleLibrary(workspace, 'all').rulesFor([]);
    expect(paths(rules)).toEqual([
      '.cursor/rules/ts.mdc',
      '.cursor/rules/deep/more.mdc',
      '.clinerules/a.md',
      '.cline/rules/c.md',
      '.github/instructions/py.instructions.md',
      '.windsurf/rules/w.md',
      '.devin/rules/d.md',
      '.clawai/rules/style.md',
    ]);
    expect(find(rules, '.cursor/rules/ts.mdc')?.scope).toEqual({
      kind: 'paths',
      patterns: ['**/*.ts'],
    });
    expect(find(rules, '.clawai/rules/style.md')?.body).toBe('Style');
  });

  it('reads only ClawAI rules when other agents are not wanted', () => {
    put('.clawai/rules/a.md', 'Mine');
    put('.cursor/rules/b.mdc', '---\nalwaysApply: true\n---\nTheirs');
    put('apps/web/AGENTS.md', 'Nested');
    const library = new ScopedRuleLibrary(workspace, 'clawai');
    expect(paths(library.rulesFor(['apps/web/a.ts']))).toEqual(['.clawai/rules/a.md']);
  });

  it('reads nested AGENTS.md, CLAUDE.md and .clawai/rules for the folders above a file', () => {
    put('apps/web/AGENTS.md', '---\nnot: a header\n---\nWeb agents');
    put('apps/web/CLAUDE.md', 'Web claude');
    put('apps/web/.clawai/rules/x.md', '---\npaths: src/*.ts\n---\nWeb x');
    put('apps/api/AGENTS.md', 'Api');
    put('AGENTS.md', 'Top, loaded elsewhere');
    const rules = new ScopedRuleLibrary(workspace, 'all').rulesFor(['apps/web/src/a.ts']);
    expect(paths(rules)).toEqual([
      'apps/web/AGENTS.md',
      'apps/web/CLAUDE.md',
      'apps/web/.clawai/rules/x.md',
    ]);
    expect(find(rules, 'apps/web/AGENTS.md')).toMatchObject({
      format: 'folder',
      base: 'apps/web',
      scope: { kind: 'always' },
    });
    expect(find(rules, 'apps/web/AGENTS.md')?.body).toContain('not: a header');
  });

  it('reads an old single-file .clinerules', () => {
    put('.clinerules', 'Be brief.');
    const rules = new ScopedRuleLibrary(workspace, 'all').rulesFor([]);
    expect(rules).toMatchObject([{ path: '.clinerules', format: 'cline', body: 'Be brief.' }]);
  });

  it('answers whether a file exists, and nothing for a folder or a missing workspace', () => {
    put('src/a.ts', 'x');
    const library = new ScopedRuleLibrary(workspace, 'all');
    expect(library.has('src/a.ts')).toBe(true);
    expect(library.has('src/missing.ts')).toBe(false);
    expect(library.has('src')).toBe(false);
    const nowhere = new ScopedRuleLibrary(path.join(workspace, 'nope'), 'all');
    expect(nowhere.has('a.ts')).toBe(false);
    expect(nowhere.rulesFor(['a.ts'])).toEqual([]);
  });
});

describe('ScopedRuleLibrary: files it will not use', () => {
  it('reports a file that is too large, empty, broken or not text, and keeps going', () => {
    put('.clawai/rules/big.md', 'x'.repeat(SCOPED_RULE_MAX_BYTES + 1));
    put('.clawai/rules/empty.md', '---\npaths: a/**\n---\n   \n');
    put('.clawai/rules/broken.md', '---\npaths: "oops\n---\nBody');
    put('.clawai/rules/binary.md', Uint8Array.from([0xff, 0xfe, 0x00, 0xc3, 0x28]));
    put('.clawai/rules/fine.md', 'Fine');
    const rules = new ScopedRuleLibrary(workspace, 'clawai').rulesFor([]);
    expect(find(rules, '.clawai/rules/big.md')?.problem).toBe('too-large');
    expect(find(rules, '.clawai/rules/empty.md')?.problem).toBe('empty');
    expect(find(rules, '.clawai/rules/broken.md')?.problem).toBe('broken-header');
    expect(find(rules, '.clawai/rules/binary.md')?.problem).toBe('unreadable');
    expect(find(rules, '.clawai/rules/fine.md')?.problem).toBeUndefined();
  });

  it('stops after the most files one run looks at', () => {
    for (let index = 0; index < SCOPED_RULES_MAX_FILES + 5; index += 1) {
      put(`.clawai/rules/r${String(index).padStart(3, '0')}.md`, `Rule ${String(index)}`);
    }
    const rules = new ScopedRuleLibrary(workspace, 'clawai').rulesFor([]);
    expect(rules.filter((entry) => entry.problem === 'too-many')).toHaveLength(5);
    expect(rules.filter((entry) => entry.problem === undefined)).toHaveLength(
      SCOPED_RULES_MAX_FILES,
    );
  });

  it('does not look deeper than the depth limit', () => {
    put('.cursor/rules/a/b/c/d/e/too-deep.mdc', '---\nalwaysApply: true\n---\nDeep');
    put('.cursor/rules/a/b/ok.mdc', '---\nalwaysApply: true\n---\nOk');
    const rules = new ScopedRuleLibrary(workspace, 'all').rulesFor([]);
    expect(paths(rules)).toEqual(['.cursor/rules/a/b/ok.mdc']);
  });
});

describe('ScopedRuleLibrary: links', () => {
  it('refuses a link to a file outside the workspace, absolute or relative', () => {
    writeFileSync(path.join(outside, 'secret.md'), 'Outside');
    const absolute = link(path.join(outside, 'secret.md'), '.clawai/rules/abs.md', 'file');
    const relative = link(
      path.relative(path.join(workspace, '.clawai', 'rules'), path.join(outside, 'secret.md')),
      '.clawai/rules/rel.md',
      'file',
    );
    const rules = new ScopedRuleLibrary(workspace, 'clawai').rulesFor([]);
    if (absolute) expect(find(rules, '.clawai/rules/abs.md')?.problem).toBe('link');
    if (relative) expect(find(rules, '.clawai/rules/rel.md')?.problem).toBe('link');
    expect(JSON.stringify(rules)).not.toContain('Outside');
  });

  it('refuses a rule folder that is a link to another place', () => {
    writeFileSync(path.join(outside, 'x.mdc'), '---\nalwaysApply: true\n---\nOutside');
    if (!link(outside, '.cursor/rules', 'dir')) return;
    const rules = new ScopedRuleLibrary(workspace, 'all').rulesFor([]);
    expect(rules).toMatchObject([{ path: '.cursor/rules', problem: 'link' }]);
    expect(JSON.stringify(rules)).not.toContain('Outside');
  });

  it('refuses a link inside the workspace that reaches a secret file', () => {
    put('.env', 'TOKEN=not-for-the-model');
    if (!link('../../.env', '.clawai/rules/env.md', 'file')) return;
    const rules = new ScopedRuleLibrary(workspace, 'clawai').rulesFor([]);
    expect(find(rules, '.clawai/rules/env.md')?.problem).toBe('link');
    expect(JSON.stringify(rules)).not.toContain('not-for-the-model');
  });

  it('follows a link that stays inside the workspace', () => {
    put('docs/shared-rule.md', 'Shared');
    if (!link('../../docs/shared-rule.md', '.clawai/rules/shared.md', 'file')) return;
    const rules = new ScopedRuleLibrary(workspace, 'clawai').rulesFor([]);
    expect(find(rules, '.clawai/rules/shared.md')).toMatchObject({ body: 'Shared' });
  });
});
