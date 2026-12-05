import { Buffer } from 'node:buffer';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  SshReadToolExecutor,
  sshReadToolDefinition,
} from '../../src/infrastructure/ssh-read-tool-executor';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { SshProcessResult } from '../../src/infrastructure/ssh-read.types';

const type = 'ssh-ed25519';
const length = Buffer.alloc(4);
length.writeUInt32BE(type.length);
const blob = Buffer.concat([length, Buffer.from(type), Buffer.alloc(32, 7)]);
const hostKey = `${type} ${blob.toString('base64')}`;

const success: SshProcessResult = {
  exitCode: 0,
  stdout: 'up 3 days',
  stderr: '',
  truncated: false,
  timedOut: false,
};

let base: string;
let home: string;
let workspace: string;

beforeEach(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'claw-ssh-test-'));
  home = path.join(base, 'home');
  workspace = path.join(base, 'repo');
  await mkdir(home, { recursive: true });
  await mkdir(workspace, { recursive: true });
  await writeFile(path.join(home, 'key'), 'not a real key');
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

function entry(change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'web',
    hostname: 'server.invalid',
    user: 'ops',
    identityFile: path.join(home, 'key'),
    hostKeys: [hostKey],
    services: ['nginx'],
    ...change,
  };
}

async function writeInventory(folder: string, change: Record<string, unknown> = {}): Promise<void> {
  await mkdir(path.join(folder, '.clawai'), { recursive: true });
  await writeFile(
    path.join(folder, '.clawai', 'ssh-hosts.json'),
    JSON.stringify({ version: 1, enabled: true, hosts: [entry()], ...change }),
  );
}

function call(operation: string, input: Record<string, unknown> = {}): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:1',
    runId: 'run:1',
    turnId: 'turn:1',
    toolName: 'ssh.read',
    toolVersion: '1.0.0',
    operation,
    arguments: input as ToolInvocation['arguments'],
    targetId: 'target:workspace',
    epochs: { account: 0, workspace: 0, target: 0, policy: 0 },
    idempotencyKey: 'key:1',
    requestedAt: '2026-12-05T00:00:00.000Z',
  };
}

function executor(result: SshProcessResult = success, homeDirectory = home) {
  const calls: { argumentList: readonly string[]; knownHosts: string; file: string }[] = [];
  const tool = new SshReadToolExecutor({
    workspaceRoots: () => [workspace],
    homeDirectory,
    run: async (argumentList) => {
      const option = argumentList.find((value) => value.startsWith('UserKnownHostsFile=')) ?? '';
      const file = option.slice(option.indexOf('"') + 1, -1);
      calls.push({ argumentList, file, knownHosts: await readFile(file, 'utf8') });
      return result;
    },
  });
  return { tool, calls };
}

describe('ssh.read', () => {
  it('is off without an inventory, and off when the inventory says so', async () => {
    const { tool, calls } = executor();
    await expect(tool.execute(call('uptime', { host: 'web' }))).rejects.toThrow(/is off/u);
    await writeInventory(home, { enabled: false });
    await expect(tool.execute(call('hosts'))).rejects.toThrow(/is off/u);
    expect(calls).toHaveLength(0);
  });

  it('lists names and services only', async () => {
    await writeInventory(home);
    const output = await executor().tool.execute(call('hosts'));
    expect(output.structured).toEqual({ hosts: [{ name: 'web', services: ['nginx'] }] });
  });

  it('runs a named operation with pinned keys and removes the key file', async () => {
    await writeInventory(home);
    const { tool, calls } = executor();
    const output = await tool.execute(call('uptime', { host: 'web' }));
    expect(output.structured).toMatchObject({ ok: true, host: 'web', stdout: 'up 3 days' });
    expect(calls[0]?.knownHosts).toBe(`claw-web ${hostKey}\n`);
    expect(calls[0]?.argumentList.slice(-2)).toEqual(['server.invalid', 'uptime']);
    expect(existsSync(calls[0]?.file ?? '')).toBe(false);
  });

  it('returns a remote failure as a result', async () => {
    await writeInventory(home);
    const { tool } = executor({ ...success, exitCode: 3 });
    const output = await tool.execute(call('service-status', { host: 'web', service: 'nginx' }));
    expect(output.structured).toMatchObject({ ok: false, exitCode: 3 });
  });

  it.each([
    ['Host key verification failed.', /pinned host key/u],
    ['ops@server.invalid: Permission denied (publickey).', /refused the key/u],
    ['connect to host server.invalid port 22: timed out', /could not connect/u],
  ])('words the transport failure "%s" without ssh text', async (stderr, expected) => {
    await writeInventory(home);
    const { tool } = executor({ ...success, exitCode: 255, stderr });
    await expect(tool.execute(call('uptime', { host: 'web' }))).rejects.toThrow(expected);
  });

  it('reports a time limit', async () => {
    await writeInventory(home);
    const { tool } = executor({ ...success, exitCode: null, timedOut: true });
    await expect(tool.execute(call('uptime', { host: 'web' }))).rejects.toThrow(/too long/u);
  });

  it.each([
    ['exec', { host: 'web' }],
    ['uptime', { host: 'web', command: 'id' }],
    ['uptime', { host: '-oProxyCommand=calc' }],
    ['uptime', { host: 'other' }],
    ['service-logs', { host: 'web', service: 'nginx;id' }],
    ['service-logs', { host: 'web', service: 'sshd' }],
    ['service-logs', { host: 'web', service: 'nginx', lines: 100_000 }],
    ['service-logs', { host: 'web', service: 'nginx', lines: '1;id' }],
  ])('refuses %s %o before ssh starts', async (operation, input) => {
    await writeInventory(home);
    const { tool, calls } = executor();
    await expect(tool.execute(call(operation, input))).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it('never reads an inventory or key that lies in the workspace', async () => {
    await writeInventory(workspace);
    await expect(executor(success, workspace).tool.execute(call('hosts'))).rejects.toThrow(
      /inside a workspace/u,
    );
    await writeFile(path.join(workspace, 'key'), 'x');
    await writeInventory(home, {
      hosts: [entry({ identityFile: path.join(workspace, 'key') })],
    });
    const { tool, calls } = executor();
    await expect(tool.execute(call('uptime', { host: 'web' }))).rejects.toThrow(
      /identity file is inside/u,
    );
    expect(calls).toHaveLength(0);
  });

  it('refuses a missing key, an oversized inventory and another tool name', async () => {
    await writeInventory(home);
    await rm(path.join(home, 'key'));
    const { tool } = executor();
    await expect(tool.execute(call('uptime', { host: 'web' }))).rejects.toThrow(/not found/u);
    await writeFile(path.join(home, '.clawai', 'ssh-hosts.json'), ' '.repeat(70_000));
    await expect(tool.execute(call('hosts'))).rejects.toThrow(/too large/u);
    await expect(tool.execute({ ...call('hosts'), toolName: 'x.y' })).rejects.toThrow(/Unknown/u);
  });

  it('declares no free-command input', () => {
    expect(sshReadToolDefinition.operations).toContain('service-logs');
    expect(
      Object.keys(Reflect.get(sshReadToolDefinition.inputSchema, 'properties') as object),
    ).toEqual(['host', 'service', 'lines']);
  });
});
