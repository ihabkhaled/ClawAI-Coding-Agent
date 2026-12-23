import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { SANDBOX_RELAY_SOURCE } from '../../src/core/command-sandbox.constants';
import { CommandEgressGate } from '../../src/sdk/command-egress-gate';

import type { CommandSandboxSettings } from '../../src/core/command-sandbox.types';

const gates: CommandEgressGate[] = [];
const directories: string[] = [];

const settings = (overrides: Partial<CommandSandboxSettings> = {}): CommandSandboxSettings => ({
  mode: 'auto',
  dockerImage: '',
  allowNetwork: true,
  allowedHosts: ['*'],
  ...overrides,
});

function gate(options: ConstructorParameters<typeof CommandEgressGate>[0] = {}): CommandEgressGate {
  const created = new CommandEgressGate({
    resolve: () => Promise.resolve(['127.0.0.1']),
    ...options,
  });
  gates.push(created);
  return created;
}

function temporary(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'claw-gate-'));
  directories.push(directory);
  return directory;
}

afterEach(async () => {
  for (const created of gates.splice(0)) await created.close();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function connectThrough(to: net.NetConnectOpts, target: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(to, () => {
      socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`);
    });
    let text = '';
    socket.on('data', (chunk: Buffer) => {
      text += chunk.toString('utf8');
    });
    socket.on('close', () => {
      resolve(text);
    });
    socket.on('error', reject);
  });
}

async function port(created: CommandEgressGate): Promise<number> {
  const route = await created.route('seatbelt');
  if (route.kind !== 'loopback') throw new Error('expected a port');
  return route.port;
}

describe('CommandEgressGate on a port', () => {
  it('starts one proxy for commands that start together', async () => {
    const created = gate();
    const [first, second] = await Promise.all([port(created), port(created)]);
    expect(first).toBe(second);
  });

  it('refuses a host that is not listed and remembers why', async () => {
    const created = gate();
    created.update(settings({ allowedHosts: ['good.example'] }));
    const before = Date.now();
    const answer = await connectThrough(
      { host: '127.0.0.1', port: await port(created) },
      'evil.example:443',
    );
    expect(answer).toContain('403');
    expect(created.refusedSince(before).join(' ')).toContain('evil.example');
    expect(created.refusedSince(Date.now() + 60_000)).toEqual([]);
  });

  it('refuses a listed name that points at this machine', async () => {
    const created = gate();
    created.update(settings());
    const answer = await connectThrough(
      { host: '127.0.0.1', port: await port(created) },
      'inside.example:443',
    );
    expect(answer).toContain('403');
  });

  it('refuses everything before any rule was given, and after the network is turned off', async () => {
    const created = gate();
    const to = { host: '127.0.0.1', port: await port(created) };
    expect(await connectThrough(to, 'good.example:443')).toContain('403');
    created.update(settings({ allowNetwork: false }));
    expect(await connectThrough(to, 'good.example:443')).toContain('403');
  });

  it('has no route for docker', async () => {
    await expect(gate().route('docker')).rejects.toThrow('SANDBOX_EGRESS_UNAVAILABLE');
  });
});

describe('CommandEgressGate on a socket', () => {
  it('fails closed when the socket cannot be made, and can be asked again', async () => {
    const created = gate({ temporaryDirectory: path.join(temporary(), 'missing') });
    await expect(created.route('bubblewrap')).rejects.toThrow('SANDBOX_EGRESS_UNAVAILABLE');
    await expect(created.route('bubblewrap')).rejects.toThrow('SANDBOX_EGRESS_UNAVAILABLE');
  });

  it.skipIf(process.platform === 'win32')(
    'listens in a private directory, survives its removal and cleans up',
    async () => {
      const created = gate({ temporaryDirectory: temporary() });
      const first = await created.route('bubblewrap');
      if (first.kind !== 'socket') throw new Error('expected a socket');
      expect(existsSync(first.socketPath)).toBe(true);
      rmSync(first.directory, { recursive: true, force: true });
      const second = await created.route('bubblewrap');
      if (second.kind !== 'socket') throw new Error('expected a socket');
      expect(second.directory).not.toBe(first.directory);
      await created.close();
      expect(existsSync(second.directory)).toBe(false);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'is reached through the relay, which passes the exit code on',
    async () => {
      const created = gate({ temporaryDirectory: temporary() });
      created.update(settings({ allowedHosts: ['good.example'] }));
      const route = await created.route('bubblewrap');
      if (route.kind !== 'socket') throw new Error('expected a socket');
      const free = await port(gate());
      const relayPort = free === 65_535 ? free - 1 : free + 1;
      const script = [
        `const s=require('node:net').connect(${String(relayPort)},'127.0.0.1',()=>s.write('CONNECT evil.example:443 HTTP/1.1\\r\\n\\r\\n'));`,
        "let t='';s.on('data',(c)=>t+=c);s.on('close',()=>{process.stdout.write(t);process.exit(7);});",
      ].join('');
      const result = await new Promise<{ code: unknown; stdout: string }>((resolve) => {
        execFile(
          process.execPath,
          [
            '-e',
            SANDBOX_RELAY_SOURCE,
            '--',
            route.socketPath,
            String(relayPort),
            process.execPath,
            '-e',
            script,
          ],
          (error, stdout) => {
            resolve({ code: error?.code, stdout });
          },
        );
      });
      expect(result.stdout).toContain('403');
      expect(result.code).toBe(7);
    },
  );
});
