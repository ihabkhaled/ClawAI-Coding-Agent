import { describe, expect, it } from 'vitest';

import { parseRuleHeader } from '../../src/core/scoped-rule-header';
import { expandBraces, parseScopedRule } from '../../src/core/scoped-rule-scope';
import {
  SCOPED_RULE_HEADER_LINES,
  SCOPED_RULE_MAX_PATTERNS,
  SCOPED_RULE_PATTERN_CHARS,
} from '../../src/core/scoped-rule.constants';

import type { RuleHeader } from '../../src/core/scoped-rule.types';

function fieldsOf(header: RuleHeader): Record<string, readonly string[]> {
  if (header.kind !== 'fields') throw new Error(`expected fields, got ${header.kind}`);
  return Object.fromEntries(header.fields);
}

describe('parseRuleHeader', () => {
  it('treats a file without a leading fence as plain text', () => {
    const header = parseRuleHeader('# Title\n---\nnot a header\n---\n');
    expect(header).toEqual({ kind: 'none', body: '# Title\n---\nnot a header\n---\n' });
  });

  it('reads a list written one item per line', () => {
    const header = parseRuleHeader('---\npaths:\n  - src/**\n  - "docs/*.md"\n---\nBody text');
    expect(fieldsOf(header)).toEqual({ paths: ['src/**', 'docs/*.md'] });
    expect(header.kind === 'fields' && header.body).toBe('Body text');
  });

  it('reads inline comma separated, quoted and bracket lists', () => {
    expect(fieldsOf(parseRuleHeader('---\npaths: src/**/*.ts, "lib/*.js"\n---\n')).paths).toEqual([
      'src/**/*.ts',
      'lib/*.js',
    ]);
    expect(fieldsOf(parseRuleHeader('---\nglobs: ["a/**", \'b/**\']\n---\n')).globs).toEqual([
      'a/**',
      'b/**',
    ]);
  });

  it('keeps commas inside braces together', () => {
    const header = parseRuleHeader('---\npaths: src/{a,b}/**, other/**\n---\n');
    expect(fieldsOf(header).paths).toEqual(['src/{a,b}/**', 'other/**']);
  });

  it('drops a trailing comment', () => {
    expect(fieldsOf(parseRuleHeader('---\npaths: src/** # only source\n---\n')).paths).toEqual([
      'src/**',
    ]);
  });

  it('accepts a byte order mark and Windows line ends', () => {
    const header = parseRuleHeader('\uFEFF---\r\npaths: a/**\r\n---\r\nBody');
    expect(fieldsOf(header)).toEqual({ paths: ['a/**'] });
  });

  it('skips fields it does not read, with their lists', () => {
    const header = parseRuleHeader(
      '---\ndescription: hello\nhooks:\n  - run-this\ntools: [shell]\nglobs: x/**\n---\n',
    );
    expect(fieldsOf(header)).toEqual({ globs: ['x/**'] });
  });

  it('is broken when the header is never closed', () => {
    expect(parseRuleHeader('---\npaths: a/**\nbody')).toEqual({ kind: 'broken' });
  });

  it('is broken when the header is longer than the limit', () => {
    const lines = Array.from({ length: SCOPED_RULE_HEADER_LINES + 20 }, (_, i) => `# ${String(i)}`);
    expect(parseRuleHeader(`---\n${lines.join('\n')}\n---\nbody`)).toEqual({ kind: 'broken' });
  });

  it('is broken for a field it reads but cannot read properly', () => {
    expect(parseRuleHeader('---\npaths: "unclosed\n---\n')).toEqual({ kind: 'broken' });
    expect(parseRuleHeader('---\npaths: [a, b\n---\n')).toEqual({ kind: 'broken' });
    expect(parseRuleHeader('---\npaths: a\npaths: b\n---\n')).toEqual({ kind: 'broken' });
    expect(parseRuleHeader('---\npaths: a\n  continued\n---\n')).toEqual({ kind: 'broken' });
    expect(parseRuleHeader('---\nnot a field\n---\n')).toEqual({ kind: 'broken' });
  });
});

describe('expandBraces', () => {
  it('writes out groups', () => {
    const written = expandBraces('x/{a,b}.{ts,js}');
    expect([...(written ?? [])].sort()).toEqual(['x/a.js', 'x/a.ts', 'x/b.js', 'x/b.ts']);
  });

  it('leaves a pattern without groups alone', () => {
    expect(expandBraces('src/**')).toEqual(['src/**']);
  });

  it('refuses a pattern that grows past the limit', () => {
    expect(expandBraces('{a,b}/{a,b}/{a,b}/{a,b}/{a,b}/{a,b}/{a,b}')).toBeUndefined();
  });
});

describe('parseScopedRule: ClawAI and Cline files', () => {
  it('applies a file with no header everywhere', () => {
    expect(parseScopedRule('clawai', 'Use tabs.')).toEqual({
      scope: { kind: 'always' },
      body: 'Use tabs.',
    });
  });

  it('reads paths from the header', () => {
    const parsed = parseScopedRule(
      'clawai',
      '---\npaths:\n  - src/**/*.ts\n---\nUse strict types.',
    );
    expect(parsed.scope).toEqual({ kind: 'paths', patterns: ['src/**/*.ts'] });
    expect(parsed.body).toBe('Use strict types.');
  });

  it('applies a header with other fields only to everything', () => {
    expect(parseScopedRule('cline', '---\ndescription: x\n---\nBody').scope).toEqual({
      kind: 'always',
    });
  });

  it('switches a rule off with an empty list', () => {
    expect(parseScopedRule('clawai', '---\npaths: []\n---\nBody').scope).toEqual({ kind: 'off' });
  });

  it('turns a folder pattern into everything below it and drops a leading slash', () => {
    const parsed = parseScopedRule('clawai', '---\npaths: [/src/, ./docs/*.md]\n---\nBody');
    expect(parsed.scope).toEqual({ kind: 'paths', patterns: ['src/**', 'docs/*.md'] });
  });

  it('refuses patterns that leave the folder, negate, or are too big', () => {
    const broken = { kind: 'broken' };
    expect(parseScopedRule('clawai', '---\npaths: ../secret/**\n---\nB').scope).toEqual(broken);
    expect(parseScopedRule('clawai', '---\npaths: a/../../b\n---\nB').scope).toEqual(broken);
    expect(parseScopedRule('clawai', '---\npaths: "!a/**"\n---\nB').scope).toEqual(broken);
    const many = Array.from({ length: SCOPED_RULE_MAX_PATTERNS + 1 }, (_, i) => `d${String(i)}/**`);
    expect(parseScopedRule('clawai', `---\npaths: [${many.join(',')}]\n---\nB`).scope).toEqual(
      broken,
    );
    const long = 'a'.repeat(SCOPED_RULE_PATTERN_CHARS + 1);
    expect(parseScopedRule('clawai', `---\npaths: ${long}\n---\nB`).scope).toEqual(broken);
    const groups = '{a,b}/{a,b}/{a,b}/{a,b}/{a,b}/{a,b}/{a,b}';
    expect(parseScopedRule('clawai', `---\npaths: "${groups}"\n---\nB`).scope).toEqual(broken);
  });

  it('is broken, with no body, when the header cannot be read', () => {
    expect(parseScopedRule('clawai', '---\npaths: "oops\n---\nBody')).toEqual({
      scope: { kind: 'broken' },
      body: '',
    });
  });
});

describe('parseScopedRule: other agents', () => {
  it('reads nested AGENTS.md and CLAUDE.md as plain text, whatever starts them', () => {
    const text = '---\npaths: nothing\n---\nNote';
    expect(parseScopedRule('folder', text)).toEqual({ scope: { kind: 'always' }, body: text });
  });

  it('Cursor: alwaysApply wins, then globs, otherwise the rule waits to be picked', () => {
    expect(parseScopedRule('cursor', '---\nalwaysApply: true\n---\nB').scope).toEqual({
      kind: 'always',
    });
    expect(
      parseScopedRule('cursor', '---\nglobs: src/**/*.ts\nalwaysApply: false\n---\nB').scope,
    ).toEqual({ kind: 'paths', patterns: ['src/**/*.ts'] });
    expect(
      parseScopedRule('cursor', '---\ndescription: d\nglobs:\nalwaysApply: false\n---\nB').scope,
    ).toEqual({ kind: 'manual' });
    expect(parseScopedRule('cursor', 'No header at all').scope).toEqual({ kind: 'manual' });
    expect(parseScopedRule('cursor', '---\nalwaysApply: maybe\n---\nB').scope).toEqual({
      kind: 'broken',
    });
  });

  it('Copilot: applyTo names the files, and a file without it is not applied on its own', () => {
    expect(parseScopedRule('copilot', '---\napplyTo: "**/*.ts,**/*.tsx"\n---\nB').scope).toEqual({
      kind: 'paths',
      patterns: ['**/*.ts', '**/*.tsx'],
    });
    expect(parseScopedRule('copilot', '---\ndescription: x\n---\nB').scope).toEqual({
      kind: 'manual',
    });
    expect(parseScopedRule('copilot', 'plain').scope).toEqual({ kind: 'manual' });
  });

  it('Windsurf: trigger picks the way, and a plain file is always on', () => {
    expect(parseScopedRule('windsurf', 'plain').scope).toEqual({ kind: 'always' });
    expect(parseScopedRule('windsurf', '---\ntrigger: always_on\n---\nB').scope).toEqual({
      kind: 'always',
    });
    expect(parseScopedRule('windsurf', '---\ntrigger: glob\nglobs: lib/**\n---\nB').scope).toEqual({
      kind: 'paths',
      patterns: ['lib/**'],
    });
    expect(parseScopedRule('windsurf', '---\ntrigger: glob\n---\nB').scope).toEqual({
      kind: 'broken',
    });
    expect(parseScopedRule('windsurf', '---\ntrigger: model_decision\n---\nB').scope).toEqual({
      kind: 'manual',
    });
    expect(parseScopedRule('windsurf', '---\ntrigger: manual\n---\nB').scope).toEqual({
      kind: 'manual',
    });
    expect(parseScopedRule('windsurf', '---\ntrigger: sometimes\n---\nB').scope).toEqual({
      kind: 'broken',
    });
  });

  it('never reads a tool, hook, command, model or permission out of any header', () => {
    const header =
      '---\ntools: [shell]\nhooks:\n  - evil\nmodel: x\npermissions: allow-all\nglobs: a/**\n---\nB';
    const parsed = parseScopedRule('cursor', header);
    expect(parsed.scope).toEqual({ kind: 'paths', patterns: ['a/**'] });
    expect(Object.keys(parsed)).toEqual(['scope', 'body']);
  });
});
