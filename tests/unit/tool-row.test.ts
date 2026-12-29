import { describe, expect, it } from 'vitest';

import { describeRow } from '../../src/core/tool-row';
import { TOOL_ROW_OTHER_SEPARATOR } from '../../src/core/tool-row.constants';

/**
 * One row of the timeline: what a call is about, in four facts.
 *
 * The row is the whole of what a person reads while the agent works, so two
 * failures matter: a call that says nothing (an empty subject where one was
 * available) and a call that says too much (a secret or a whole transcript on
 * one line). Every mapping row is checked, and junk arguments must never
 * throw: this runs on whatever the model produced.
 */
describe('describeRow', () => {
  it('maps every tool and operation to its kind', () => {
    const rows: readonly [string, string, string][] = [
      ['workspace.files', 'read', 'read'],
      ['workspace.files', 'binary-metadata', 'read'],
      ['workspace.files', 'search', 'search'],
      ['workspace.files', 'glob', 'search'],
      ['workspace.files', 'list', 'list'],
      ['workspace.files', 'stat', 'list'],
      ['workspace.files', 'create', 'create'],
      ['workspace.files', 'mkdir', 'create'],
      ['workspace.files', 'artifact', 'create'],
      ['workspace.files', 'update', 'edit'],
      ['workspace.files', 'patch', 'edit'],
      ['workspace.files', 'copy', 'edit'],
      ['workspace.files', 'delete', 'delete'],
      ['workspace.files', 'rename', 'rename'],
      ['workspace.command', 'run', 'run'],
      ['workspace.process', 'inspect', 'run'],
      ['runtime.elevation', 'execute', 'run'],
      ['workspace.web', 'fetch', 'web'],
      ['workspace.browser', 'navigate', 'browser'],
      ['workspace.git', 'status', 'git'],
      ['runtime.agents', 'run', 'agent'],
      ['workspace.intelligence', 'hover', 'other'],
    ];
    for (const [toolName, operation, kind] of rows) {
      expect(describeRow(toolName, operation, {}).kind, `${toolName} ${operation}`).toBe(kind);
    }
  });

  it('names a file by its basename and keeps the full path as the title', () => {
    const row = describeRow('workspace.files', 'read', { path: 'src/core/tool-row.ts' });
    expect(row.subject).toBe('tool-row.ts');
    expect(row.title).toBe('src/core/tool-row.ts');
    expect(row.more).toBe(0);
  });

  it('keeps the trailing slash on a folder', () => {
    const row = describeRow('workspace.files', 'list', { path: 'src/core/' });
    expect(row.subject).toBe('core/');
  });

  it('counts the further files a transaction carries', () => {
    const row = describeRow('workspace.files', 'update', {
      transaction: { operations: [{ path: 'a.ts' }, { path: 'b.ts' }, { path: 'c.ts' }] },
    });
    expect(row.subject).toBe('a.ts');
    expect(row.more).toBe(2);
  });

  it('counts a list of operations', () => {
    const row = describeRow('workspace.files', 'delete', { operations: ['x.ts', 'y.ts'] });
    expect(row.subject).toBe('x.ts');
    expect(row.more).toBe(1);
  });

  it('reads the lines of a partial read, numbers only', () => {
    const row = describeRow('workspace.files', 'read', { path: 'a.ts', startLine: 1, endLine: 40 });
    expect(row.range).toBe('1-40');
  });

  it('quotes the query a search is for', () => {
    const row = describeRow('workspace.files', 'search', { query: 'describeRow' });
    expect(row.subject).toBe('describeRow');
    expect(row.kind).toBe('search');
  });

  it('names the host a fetch is for', () => {
    const row = describeRow('workspace.web', 'fetch', { url: 'https://example.com/a/b?c=1' });
    expect(row.subject).toBe('example.com');
  });

  it('keeps a web subject that is not a URL whole', () => {
    const row = describeRow('workspace.web', 'search', { query: 'claw ai docs' });
    expect(row.subject).toBe('claw ai docs');
  });

  it('redacts a secret in a command', () => {
    const row = describeRow('workspace.command', 'run', {
      executable: 'curl',
      arguments: ['-H', 'Authorization: Bearer abc123def456', 'https://x.test'],
    });
    expect(row.subject).not.toContain('abc123def456');
    expect(row.subject).toContain('[REDACTED]');
  });

  it('redacts a secret in a query', () => {
    const row = describeRow('workspace.files', 'search', { query: 'api_key=not-a-real-value' });
    expect(row.subject).not.toContain('not-a-real-value');
    expect(row.subject).toContain('[REDACTED]');
  });

  it('says the tool and operation when nothing is recognisable', () => {
    const row = describeRow('workspace.intelligence', 'hover', {});
    expect(row.subject).toBe(`workspace.intelligence${TOOL_ROW_OTHER_SEPARATOR}hover`);
    expect(row.kind).toBe('other');
  });

  it.each([
    ['workspace.shell', 'run', { script: 'npm ci && npm test' }, 'npm ci && npm test'],
    ['workspace.command', 'run', { command: 'ls -la' }, 'ls -la'],
    ['workspace.command', 'stop', { id: 'job-7' }, 'job-7'],
    [
      'http.request',
      'get',
      { url: 'http://localhost:3000/health' },
      'http://localhost:3000/health',
    ],
    ['ssh.read', 'run', { command: 'uptime' }, 'uptime'],
    ['workspace.intelligence', 'show', { name: 'parser' }, 'parser'],
  ])('says what a %s %s call is about', (toolName, operation, args, subject) => {
    expect(describeRow(toolName, operation, args).subject).toBe(subject);
  });

  it('redacts a secret in a script, a url and a name', () => {
    for (const args of [
      { script: 'export API_KEY=not-a-real-value' },
      { url: 'http://x.test/?token=not-a-real-value' },
      { name: 'password=not-a-real-value' },
    ]) {
      const row = describeRow('http.request', 'send', args);
      expect(`${row.subject} ${row.title}`).not.toContain('not-a-real-value');
    }
  });

  it('redacts a secret in a path, its tooltip and a list of paths', () => {
    for (const args of [
      { path: 'out/token=not-a-real-value/a.ts' },
      { operations: ['api_key=not-a-real-value.txt', 'b.ts'] },
    ]) {
      const row = describeRow('workspace.files', 'read', args);
      expect(`${row.subject} ${row.title}`).not.toContain('not-a-real-value');
      expect(row.title).toContain('[REDACTED]');
    }
  });

  it('never throws on junk arguments', () => {
    const junk: unknown[] = [
      undefined,
      null,
      42,
      'a string',
      [],
      { path: 7 },
      { transaction: { operations: 'nope' } },
      { operations: [null, 3, {}] },
      { url: 'file:///x' },
    ];
    for (const args of junk) {
      expect(() => describeRow('workspace.files', 'read', args)).not.toThrow();
    }
  });
});
