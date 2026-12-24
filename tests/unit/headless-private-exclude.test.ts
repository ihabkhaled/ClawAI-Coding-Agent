import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { privateExcludeFor } from '../../src/headless/headless-private-exclude';
import { stripJsonComments } from '../../src/headless/headless-settings-json';
import { parseOrchestrateArgs } from '../../src/headless/orchestrate-args';

let workspace = '';

function settings(text: string): void {
  mkdirSync(path.join(workspace, '.vscode'), { recursive: true });
  writeFileSync(path.join(workspace, '.vscode', 'settings.json'), text, 'utf8');
}

function headless(...argv: string[]) {
  return parseHeadlessArgs(['-p', 'task', ...argv], {}, workspace);
}

function problemOf(parsed: { kind: string; message?: string }): string {
  if (parsed.kind !== 'usage') throw new Error(`expected usage, got ${parsed.kind}`);
  return parsed.message ?? '';
}

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'clawai-exclude-'));
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

describe('stripJsonComments', () => {
  it('drops comments and trailing commas and keeps strings whole', () => {
    const text = '{\n // note\n "a": "http://x/*not*/,]", /* c */\n "b": [1, 2,],\n}';
    expect(JSON.parse(stripJsonComments(text))).toEqual({ a: 'http://x/*not*/,]', b: [1, 2] });
  });

  it('ignores a byte order mark', () => {
    expect(JSON.parse(stripJsonComments('\uFEFF{"a":1}'))).toEqual({ a: 1 });
  });
});

describe('--private-exclude', () => {
  it('is a comma list and repeatable, like --write-deny', () => {
    const parsed = headless('--private-exclude', 'a/**,b.txt', '--private-exclude', 'c');
    expect(parsed.kind === 'run' && parsed.invocation.privateExclude).toEqual([
      'a/**',
      'b.txt',
      'c',
    ]);
  });

  it('is unset when nothing names a private file', () => {
    const parsed = headless();
    expect(parsed.kind === 'run' && parsed.invocation.privateExclude).toBeUndefined();
  });

  it('is read for the orchestrate command as well', () => {
    const parsed = parseOrchestrateArgs(
      ['--plan', 'p.json', '--private-exclude', 'x/**'],
      {},
      workspace,
    );
    expect(parsed.kind === 'run' && parsed.invocation.privateExclude).toEqual(['x/**']);
  });
});

describe('clawAI.exclude in .vscode/settings.json', () => {
  it('is read with comments and trailing commas, and merged after the flag-free list', () => {
    settings('{\n  // keep out\n  "clawAI.exclude": ["secrets/**", "notes.md",],\n}');
    const parsed = headless('--private-exclude', 'extra/**,notes.md');
    expect(parsed.kind === 'run' && parsed.invocation.privateExclude).toEqual([
      'secrets/**',
      'notes.md',
      'extra/**',
    ]);
  });

  it('is read for the orchestrate command from the working folder', () => {
    settings('{"clawAI.exclude": ["vault/**"]}');
    const parsed = parseOrchestrateArgs(['--plan', 'p.json'], {}, workspace);
    expect(parsed.kind === 'run' && parsed.invocation.privateExclude).toEqual(['vault/**']);
  });

  it('is fine when there is no file, an empty file or no such key', () => {
    expect(privateExcludeFor(workspace, undefined)).toBeUndefined();
    settings('   ');
    expect(privateExcludeFor(workspace, undefined)).toBeUndefined();
    settings('{"editor.tabSize": 2}');
    expect(privateExcludeFor(workspace, ['a'])).toEqual(['a']);
  });

  it.each([
    ['not JSON', '{"clawAI.exclude": ['],
    ['not an object', '["clawAI.exclude"]'],
    ['not a list', '{"clawAI.exclude": "secrets/**"}'],
    ['a list with a number', '{"clawAI.exclude": ["a", 3]}'],
  ])('stops with a usage error when the file is %s', (_name, text) => {
    settings(text);
    const message = problemOf(headless());
    expect(message).toContain('.vscode');
    expect(message).not.toContain('secrets');
    expect(problemOf(parseOrchestrateArgs(['--plan', 'p.json'], {}, workspace))).toContain(
      '.vscode',
    );
  });

  it('stops when the settings path cannot be read as a file', () => {
    mkdirSync(path.join(workspace, '.vscode', 'settings.json'), { recursive: true });
    expect(problemOf(headless())).toContain('cannot be read');
  });
});
