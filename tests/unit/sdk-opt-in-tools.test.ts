import { Buffer } from 'node:buffer';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { agentToolkit } from '../../src/sdk/agent-toolkit';
import { contractToolkit } from '../../src/sdk/contract-toolkit';
import { sshReadToolkit } from '../../src/sdk/ssh-read-toolkit';

import type { SshProcessRunner } from '../../src/infrastructure/ssh-read.types';
import type { AgentToolkit } from '../../src/sdk/agent-sdk.types';
import type { AgentPermissions } from '../../src/sdk/workspace-toolkit.types';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const type = 'ssh-ed25519';
const length = Buffer.alloc(4);
length.writeUInt32BE(type.length);
const hostKey = `${type} ${Buffer.concat([length, Buffer.from(type), Buffer.alloc(32, 7)]).toString('base64')}`;

let base: string;
let home: string;
let workspace: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'claw-opt-in-'));
  home = path.join(base, 'home');
  workspace = path.join(base, 'repo');
  mkdirSync(path.join(home, '.clawai'), { recursive: true });
  mkdirSync(workspace, { recursive: true });
  writeFileSync(path.join(home, 'key'), 'not a real key');
  writeFileSync(
    path.join(home, '.clawai', 'ssh-hosts.json'),
    JSON.stringify({
      version: 1,
      enabled: true,
      hosts: [
        {
          name: 'web',
          hostname: 'server.invalid',
          user: 'ops',
          identityFile: path.join(home, 'key'),
          hostKeys: [hostKey],
          services: ['nginx'],
        },
      ],
    }),
  );
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

const names = (toolkit: AgentToolkit): string[] =>
  toolkit.definitions.map((entry) => (entry as { readonly name: string }).name);

const call = (toolName: string, operation: string, args: Record<string, unknown> = {}) => ({
  toolName,
  operation,
  arguments: args,
});

const ran = vi.fn<SshProcessRunner>(() =>
  Promise.resolve({ exitCode: 0, stdout: 'up', stderr: '', truncated: false, timedOut: false }),
);

describe('the switches', () => {
  const config = (permissions: AgentPermissions) => ({
    auth: { token: 't' },
    workspaceRoot: workspace,
    permissions,
  });

  it('offers neither tool from the grants alone, nor from the switch alone', () => {
    const granted = agentToolkit(config({ allow: ['read', 'ssh', 'contract'] }));
    expect(names(granted)).not.toContain('ssh.read');
    expect(names(granted)).not.toContain('workspace.contract');
    const switched = agentToolkit({
      ...config({ allow: ['read', 'http', 'command'] }),
      sshRead: true,
      contractChecks: true,
    });
    expect(names(switched)).not.toContain('ssh.read');
    expect(names(switched)).not.toContain('workspace.contract');
  });

  it('offers both with the switch and the grant', () => {
    const toolkit = agentToolkit({
      ...config({ allow: ['read', 'ssh', 'contract'] }),
      sshRead: true,
      contractChecks: true,
    });
    expect(names(toolkit)).toEqual(expect.arrayContaining(['ssh.read', 'workspace.contract']));
  });
});

describe('ssh.read in the SDK', () => {
  const toolkit = (permissions: AgentPermissions, roots = [workspace]) =>
    sshReadToolkit(roots, permissions, { homeDirectory: home, run: ran });

  it('with no approver lists the hosts and denies every connection', async () => {
    const tools = toolkit({ allow: ['ssh'] });
    expect(await tools.authorize?.(call('ssh.read', 'hosts'))).toBe(true);
    expect(await tools.authorize?.(call('ssh.read', 'uptime', { host: 'web' }))).toBe(false);
    expect(await tools.execute(call('ssh.read', 'hosts'))).toEqual({
      hosts: [{ name: 'web', services: ['nginx'] }],
    });
  });

  it('asks for a connection with its own category, and takes only an exact true', async () => {
    const approve = vi.fn(() => true);
    const request = call('ssh.read', 'uptime', { host: 'web' });
    expect(await toolkit({ allow: ['ssh'], approve }).authorize?.(request)).toBe(true);
    expect(approve).toHaveBeenCalledWith({ ...request, category: 'ssh' });
    expect(await toolkit({ allow: ['ssh'], approve: () => false }).authorize?.(request)).toBe(
      false,
    );
    expect(await toolkit({ allow: ['ssh'], approve }).execute(request)).toMatchObject({
      ok: true,
      host: 'web',
      stdout: 'up',
    });
  });

  it('refuses unknown operations, inherited names and another tool', async () => {
    const tools = toolkit({ allow: ['ssh'], approve: () => true });
    expect(await tools.authorize?.(call('ssh.read', 'reboot'))).toBe(false);
    expect(await tools.authorize?.(call('ssh.read', 'constructor'))).toBe(false);
    expect(await tools.authorize?.(call('workspace.shell', 'uptime'))).toBe(false);
  });

  it('refuses an inventory inside any root a repository controls, a parent root included', async () => {
    const child = path.join(workspace, 'child');
    mkdirSync(child);
    const tools = toolkit({ allow: ['ssh'], approve: () => true }, [child, base]);
    await expect(tools.execute(call('ssh.read', 'hosts'))).rejects.toThrow();
  });
});

describe('workspace.contract in the SDK', () => {
  let server: Server;
  let origin: string;
  const seen: string[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      seen.push(`${request.method ?? ''} ${request.url ?? ''}`);
      response.writeHead(200, { 'content-type': 'application/json' }).end('{"id":"seven"}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    seen.length = 0;
    const schema = { required: ['id'], properties: { id: { type: 'integer' } } };
    const responses = { '200': { content: { 'application/json': { schema } } } };
    writeFileSync(
      path.join(workspace, 'openapi.json'),
      JSON.stringify({
        openapi: '3.0.3',
        info: { title: 'Pets' },
        paths: { '/pets': { get: { responses }, post: { responses } } },
      }),
    );
  });

  const check = (url: string) => call('workspace.contract', 'check', { path: 'openapi.json', url });

  it('checks an allowed host, reports the wrong type and never sends the POST', async () => {
    const tools = contractToolkit(workspace, { allow: ['contract'], httpAllowHosts: [origin] });
    expect(await tools.authorize?.(check(`http://${origin}`))).toBe(true);
    const report = await tools.execute(check(`http://${origin}`));
    expect(report).toMatchObject({ ok: false, failed: 1, skipped: 1 });
    expect(JSON.stringify(report)).toContain('id is string, expected integer');
    expect(seen).toEqual(['GET /pets']);
  });

  it('reaches nothing without a listed host, and refuses a file outside the workspace', async () => {
    const tools = contractToolkit(workspace, { allow: ['contract'] });
    await Promise.allSettled([Promise.resolve(tools.execute(check(`http://${origin}`)))]);
    expect(seen).toEqual([]);
    await expect(
      tools.execute(call('workspace.contract', 'list', { path: '../home/key' })),
    ).rejects.toThrow();
  });

  it('takes no unknown argument, such as the editor rootKey', async () => {
    const tools = contractToolkit(workspace, { allow: ['contract'] });
    await expect(
      tools.execute(
        call('workspace.contract', 'list', { path: 'openapi.json', rootKey: 'workspace-2' }),
      ),
    ).rejects.toThrow();
  });
});
