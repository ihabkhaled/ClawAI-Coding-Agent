import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveToolLimits } from '../../src/core/tool-limits';
import { parseRunRequest } from '../../src/sdk/command-tool-request';
import { executeWorkspaceTool } from '../../src/sdk/workspace-tool-executor';

import type { ToolLimitValues } from '../../src/core/tool-limits.types';

const created: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const directory of created.splice(0)) {
    rmSync(directory, { force: true, recursive: true, maxRetries: 10, retryDelay: 100 });
  }
});

function workspace(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'claw-limits-'));
  created.push(directory);
  return directory;
}

function put(root: string, relative: string, content: string | Buffer): void {
  const target = path.join(root, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

async function call(
  root: string,
  toolName: string,
  operation: string,
  args: Record<string, unknown>,
  toolLimits?: ToolLimitValues,
): Promise<Record<string, unknown>> {
  return (await executeWorkspaceTool(
    { toolName, operation, arguments: args },
    { workspace: root, allowedExecutables: ['node'], toolLimits },
  )) as Record<string, unknown>;
}

const file = (root: string, op: string, args: Record<string, unknown>, l?: ToolLimitValues) =>
  call(root, 'workspace.file', op, args, l);

describe('search limits', () => {
  it('searchMaxMatches caps the matches and says it truncated', async () => {
    const root = workspace();
    put(root, 'a.txt', 'hit\n'.repeat(60));
    const capped = await file(
      root,
      'search',
      { query: 'hit' },
      resolveToolLimits({ searchMaxMatches: 10 }),
    );
    expect((capped.matches as unknown[]).length).toBe(10);
    expect(capped.truncated).toBe(true);
    expect(capped.hint).toContain('More matches exist');
    const raised = await file(root, 'search', { query: 'hit' });
    expect((raised.matches as unknown[]).length).toBe(60);
    expect(raised.truncated).toBe(false);
  });

  it('a raised searchMaxMatches returns more than the old 100', async () => {
    const root = workspace();
    put(root, 'a.txt', 'hit\n'.repeat(250));
    const old = await file(root, 'search', { query: 'hit' });
    expect((old.matches as unknown[]).length).toBe(100);
    const more = await file(
      root,
      'search',
      { query: 'hit' },
      resolveToolLimits({ searchMaxMatches: 300 }),
    );
    expect((more.matches as unknown[]).length).toBe(250);
  });

  it('searchMaxFileKilobytes skips bigger files', async () => {
    const root = workspace();
    put(root, 'big.txt', `needle\n${'x'.repeat(100 * 1024)}`);
    put(root, 'small.txt', 'needle\n');
    const limited = await file(
      root,
      'search',
      { query: 'needle' },
      resolveToolLimits({ searchMaxFileKilobytes: 64 }),
    );
    expect((limited.matches as { path: string }[]).map((m) => m.path)).toEqual(['small.txt']);
    expect(limited.filesSkipped).toBe(1);
    const plain = await file(root, 'search', { query: 'needle' });
    expect((plain.matches as unknown[]).length).toBe(2);
  });

  it('searchTimeoutSeconds sets the walk deadline; absent keeps the 8 second default', async () => {
    const root = workspace();
    put(root, 'a.txt', 'x\n');
    put(root, 'b.txt', 'x\n');
    const jump = (): void => {
      let first = true;
      vi.spyOn(Date, 'now').mockImplementation(() => {
        if (first) {
          first = false;
          return 1_000_000;
        }
        return 1_006_000; // 6 seconds later
      });
    };
    jump();
    const absent = await file(root, 'search', { query: 'x' });
    expect(absent.timedOut).toBeUndefined();
    vi.restoreAllMocks();
    jump();
    const five = await file(
      root,
      'search',
      { query: 'x' },
      resolveToolLimits({ searchTimeoutSeconds: 5 }),
    );
    expect(five.timedOut).toBe(true);
    vi.restoreAllMocks();
    jump();
    const twenty = await file(
      root,
      'search',
      { query: 'x' },
      resolveToolLimits({ searchTimeoutSeconds: 20 }),
    );
    expect(twenty.timedOut).toBeUndefined();
  });
});

describe('glob, list and read limits', () => {
  it('globMaxResults caps the paths', async () => {
    const root = workspace();
    for (let index = 0; index < 60; index += 1)
      put(root, `f${String(index).padStart(2, '0')}.ts`, '');
    const capped = await file(
      root,
      'glob',
      { pattern: '*.ts' },
      resolveToolLimits({ globMaxResults: 50 }),
    );
    expect((capped.paths as unknown[]).length).toBe(50);
    expect(capped.truncated).toBe(true);
    const plain = await file(root, 'glob', { pattern: '*.ts' });
    expect((plain.paths as unknown[]).length).toBe(60);
  });

  it('listMaxEntries caps the entries and the hint prints the real number', async () => {
    const root = workspace();
    for (let index = 0; index < 60; index += 1)
      put(root, `f${String(index).padStart(2, '0')}.ts`, '');
    const capped = await file(root, 'list', {}, resolveToolLimits({ listMaxEntries: 50 }));
    expect((capped.entries as unknown[]).length).toBe(50);
    expect(capped.truncated).toBe(true);
    expect(capped.hint).toContain('Only 50 entries');
    const plain = await file(root, 'list', {});
    expect((plain.entries as unknown[]).length).toBe(60);
    expect(plain.truncated).toBe(false);
  });

  it('readMaxMegabytes refuses a bigger file with the real number', async () => {
    const root = workspace();
    put(root, 'two.txt', 'a'.repeat(2 * 1024 * 1024));
    await expect(
      file(root, 'read', { path: 'two.txt' }, resolveToolLimits({ readMaxMegabytes: 1 })),
    ).rejects.toThrow(`over the ${String(1024 * 1024)}-byte read limit`);
    const plain = await file(root, 'read', { path: 'two.txt' });
    expect(plain.path).toBe('two.txt');
  });

  it('a raised readMaxMegabytes opens a file the old limit refused', async () => {
    const root = workspace();
    put(root, 'six.txt', 'a'.repeat(6 * 1024 * 1024));
    await expect(file(root, 'read', { path: 'six.txt' })).rejects.toThrow(
      '5242880-byte read limit',
    );
    const raised = await file(
      root,
      'read',
      { path: 'six.txt' },
      resolveToolLimits({ readMaxMegabytes: 8 }),
    );
    expect(raised.path).toBe('six.txt');
  });
});

describe('command limits', () => {
  it('the default timeout and its ceiling come from the limits', () => {
    const limits = resolveToolLimits({ commandTimeoutSeconds: 30, commandMaxTimeoutSeconds: 90 });
    const request = (args: Record<string, unknown>) =>
      parseRunRequest({ executable: 'node', ...args }, workspace(), limits);
    expect(request({}).timeoutMs).toBe(30_000);
    expect(request({ timeoutMs: 600_000 }).timeoutMs).toBe(90_000);
    expect(request({ timeoutMs: 5_000 }).timeoutMs).toBe(5_000);
  });

  it('commandOutputChars is the default output size, and the model may still ask for more', () => {
    const limits = resolveToolLimits({ commandOutputChars: 4_000 });
    expect(parseRunRequest({ executable: 'node' }, workspace(), limits).maxOutputChars).toBe(4_000);
    expect(
      parseRunRequest({ executable: 'node', maxOutputChars: 9_000 }, workspace(), limits)
        .maxOutputChars,
    ).toBe(9_000);
  });

  it('absent limits keep 120 s, 1800 s and 24000 characters', () => {
    const request = parseRunRequest({ executable: 'node' }, workspace());
    expect(request.timeoutMs).toBe(120_000);
    expect(request.maxOutputChars).toBe(24_000);
    expect(
      parseRunRequest({ executable: 'node', timeoutMs: 9_999_999 }, workspace()).timeoutMs,
    ).toBe(1_800_000);
  });

  it('a lowered default timeout kills a sleeping command', async () => {
    const root = workspace();
    const result = await call(
      root,
      'workspace.command',
      'run',
      { executable: 'node', arguments: ['-e', 'setTimeout(()=>{},60000)'] },
      resolveToolLimits({ commandTimeoutSeconds: 10 }),
    );
    expect(result.timedOut).toBe(true);
  }, 40_000);

  it('commandOutputChars shortens a long output', async () => {
    const root = workspace();
    const script = 'process.stdout.write("z".repeat(12000))';
    const args = { executable: 'node', arguments: ['-e', script] };
    const short = await call(
      root,
      'workspace.command',
      'run',
      args,
      resolveToolLimits({ commandOutputChars: 4_000 }),
    );
    const plain = await call(root, 'workspace.command', 'run', args);
    expect(String(short.stdout).length).toBeLessThan(5_000);
    expect(String(plain.stdout).length).toBeGreaterThan(11_000);
  });
});
