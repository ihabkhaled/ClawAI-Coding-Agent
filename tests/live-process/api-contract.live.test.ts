import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ContractToolExecutor } from '../../src/infrastructure/contract-tool-executor';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { ChildProcess } from 'node:child_process';

/**
 * `workspace.contract` against a real API in its own process. v1 matches the
 * file; v2 is the same API after three real breaking changes. The server prints
 * every request it receives, so "nothing but GET and HEAD was sent" is read from
 * the server, not assumed.
 */
const FIXTURE = path.join(__dirname, 'fixtures', 'api');

interface Running {
  readonly child: ChildProcess;
  readonly base: string;
  readonly port: number;
  readonly requests: { method: string; url: string; headers: Record<string, string> }[];
}

async function start(version: 'v1' | 'v2'): Promise<Running> {
  const child = spawn(process.execPath, [path.join(FIXTURE, 'server.mjs'), version], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const requests: Running['requests'] = [];
  const port = await new Promise<number>((resolve, reject) => {
    child.once('error', reject);
    createInterface({ input: child.stdout }).on('line', (line) => {
      const parsed = JSON.parse(line) as {
        listening?: number;
        method: string;
        url: string;
        headers: Record<string, string>;
      };
      if (parsed.listening === undefined) requests.push(parsed);
      else resolve(parsed.listening);
    });
  });
  return { child, base: `http://127.0.0.1:${String(port)}`, port, requests };
}

let workspace = '';
let v1: Running;
let v2: Running;
const enabled = { value: true };
let allowed: string[] = [];

function executor(): ContractToolExecutor {
  return new ContractToolExecutor(
    { enabled: () => enabled.value, httpAllowHosts: () => allowed },
    () => workspace,
  );
}

function call(operation: 'list' | 'check', args: Record<string, unknown>): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation-0001',
    runId: 'run-id-0001',
    turnId: 'turn-id-0001',
    idempotencyKey: 'invocation-key-0001',
    requestedAt: '2026-12-23T10:00:00.000Z',
    toolName: 'workspace.contract',
    toolVersion: '1.0.0',
    operation,
    targetId: 'target:workspace',
    arguments: args,
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    // Paths and reports are plain JSON in every case below.
  } as ToolInvocation;
}

interface Report {
  ok: boolean;
  passed: number;
  failed: number;
  skipped: number;
  results: { name: string; status: string; reasons?: string[]; problems?: string[] }[];
}

beforeAll(async () => {
  workspace = await mkdtemp(path.join(tmpdir(), 'claw-e5-api-'));
  await mkdir(path.join(workspace, 'docs'));
  await copyFile(path.join(FIXTURE, 'openapi.json'), path.join(workspace, 'docs', 'openapi.json'));
  [v1, v2] = await Promise.all([start('v1'), start('v2')]);
  allowed = [`127.0.0.1:${String(v1.port)}`, `127.0.0.1:${String(v2.port)}`];
});

afterAll(async () => {
  v1.child.kill();
  v2.child.kill();
  await rm(workspace, { recursive: true, force: true });
});

describe('workspace.contract against a real API process', () => {
  it('lists the operations and sends nothing', async () => {
    const before = v1.requests.length;
    const { structured } = await executor().execute(call('list', { path: 'docs/openapi.json' }));
    expect(structured).toMatchObject({ format: 'openapi', title: 'Users API' });
    expect(v1.requests.length).toBe(before);
  });

  it('passes while the API still matches the file', async () => {
    const { structured } = await executor().execute(
      call('check', { path: 'docs/openapi.json', url: v1.base }),
    );
    const report = structured as unknown as Report;
    expect(report.failed).toBe(0);
    expect(report.passed).toBe(2);
    // The two operations that change data are counted as not run, so ok stays false.
    expect(report.skipped).toBe(2);
    expect(report.ok).toBe(false);
  });

  it('never sends a POST or a DELETE, and sends no credential header', async () => {
    const methods = new Set([...v1.requests, ...v2.requests].map((request) => request.method));
    expect([...methods].every((method) => method === 'GET' || method === 'HEAD')).toBe(true);
    for (const request of v1.requests) {
      expect(request.headers.authorization).toBeUndefined();
      expect(request.headers.cookie).toBeUndefined();
    }
  });

  it('reports the breaking change: status, renamed field and changed type', async () => {
    const { structured } = await executor().execute(
      call('check', { path: 'docs/openapi.json', url: v2.base }),
    );
    const report = structured as unknown as Report;
    expect(report.ok).toBe(false);
    expect(report.failed).toBe(2);
    const text = JSON.stringify(report.results);
    expect(text).toContain('Status 503, expected 200.');
    expect(text).toContain('The response is missing name.');
    expect(text).toContain('Wrong type: id is string, expected integer.');
    const methods = new Set(v2.requests.map((request) => request.method));
    expect([...methods]).toEqual(['GET']);
  });

  it('refuses a host the person did not allow, before any request', async () => {
    allowed = [];
    const before = v1.requests.length;
    const outcome = await executor()
      .execute(call('check', { path: 'docs/openapi.json', url: v1.base }))
      .then((result) => JSON.stringify(result.structured))
      .catch((error: unknown) => (error as Error).message);
    expect(v1.requests.length).toBe(before);
    expect(outcome).toMatch(/not allowed|refused|allow/iu);
    allowed = [`127.0.0.1:${String(v1.port)}`, `127.0.0.1:${String(v2.port)}`];
  });

  it('is off until the person switches it on', async () => {
    enabled.value = false;
    const before = v1.requests.length;
    await expect(
      executor().execute(call('check', { path: 'docs/openapi.json', url: v1.base })),
    ).rejects.toThrow(/is off/u);
    expect(v1.requests.length).toBe(before);
    enabled.value = true;
  });

  it('will not read a contract file outside the workspace', async () => {
    await expect(
      executor().execute(call('list', { path: '../../../../etc/passwd' })),
    ).rejects.toThrow();
  });
});
