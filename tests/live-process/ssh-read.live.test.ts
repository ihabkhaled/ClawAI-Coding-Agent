import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SshReadToolExecutor } from '../../src/infrastructure/ssh-read-tool-executor';

import { dockerAvailable, execute } from './docker-helpers';

import type { SshReadToolCall } from '../../src/infrastructure/ssh-read.types';

/**
 * The real `ssh` program against a real sshd in a throwaway container. The
 * server's ForceCommand records the exact command string that arrived, so what
 * the tool sent is read from the server, not from the tool's own claim.
 */
const IMAGE = 'claw-e5-sshd';
const CONTAINER = `claw-e5-sshd-${String(process.pid)}`;
const FIXTURE = path.join(__dirname, 'fixtures', 'sshd');

const hasDocker = await dockerAvailable();

let base = '';
let home = '';
let port = 0;
let hostKey = '';
let key = '';
let tool: SshReadToolExecutor;

function call(operation: string, args: Record<string, unknown> = {}): SshReadToolCall {
  return { toolName: 'ssh.read', operation, arguments: args };
}

async function onServer(command: string): Promise<string> {
  return (await execute('docker', ['exec', CONTAINER, 'sh', '-c', command])).stdout;
}

async function writeInventory(change: Record<string, unknown> = {}): Promise<void> {
  const host = {
    name: 'box',
    hostname: '127.0.0.1',
    port,
    user: 'ops',
    identityFile: key,
    hostKeys: [hostKey],
    services: ['nginx'],
    ...change,
  };
  await writeFile(
    path.join(home, '.clawai', 'ssh-hosts.json'),
    JSON.stringify({ version: 1, enabled: true, hosts: [host] }),
  );
}

describe.skipIf(!hasDocker)('ssh.read against a real sshd', () => {
  beforeAll(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'claw-e5-ssh-'));
    home = path.join(base, 'home');
    await mkdir(path.join(home, '.clawai'), { recursive: true });
    key = path.join(base, 'id');
    await execute('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
    await execute('docker', ['build', '-q', '-t', IMAGE, FIXTURE]);
    await execute('docker', ['run', '-d', '--name', CONTAINER, '-p', '127.0.0.1::22', IMAGE]);
    await execute('docker', ['cp', `${key}.pub`, `${CONTAINER}:/home/ops/.ssh/authorized_keys`]);
    await onServer(
      'chown ops:ops /home/ops/.ssh/authorized_keys; chmod 600 /home/ops/.ssh/authorized_keys',
    );
    const mapped = (await execute('docker', ['port', CONTAINER, '22/tcp'])).stdout;
    port = Number(/:(\d+)\s*$/mu.exec(mapped.trim().split('\n')[0] ?? '')?.[1]);
    hostKey = (await onServer('cat /etc/ssh/ssh_host_ed25519_key.pub'))
      .trim()
      .split(' ')
      .slice(0, 2)
      .join(' ');
    await writeInventory();
    tool = new SshReadToolExecutor({ workspaceRoots: () => [], homeDirectory: home });
    // The sshd needs a moment before the first connection.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        await tool.execute(call('uptime', { host: 'box' }));
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    await onServer(': > /var/log/ssh-commands');
  });

  afterAll(async () => {
    await execute('docker', ['rm', '-f', CONTAINER]).catch(() => undefined);
    await rm(base, { recursive: true, force: true });
  });

  it('lists the hosts without touching the network', async () => {
    const out = await tool.execute(call('hosts'));
    expect(out.structured).toEqual({ hosts: [{ name: 'box', services: ['nginx'] }] });
  });

  it('runs every fixed look on the real server and gets real output', async () => {
    const expected: Record<string, RegExp> = {
      uptime: /up /u,
      disk: /Filesystem/u,
      memory: /total/u,
      processes: /PID/u,
      os: /NAME=.*\n[\s\S]*Linux/u,
      ports: /LISTEN/u,
      containers: /docker-shim ps --all/u,
    };
    for (const [operation, pattern] of Object.entries(expected)) {
      const { structured } = await tool.execute(call(operation, { host: 'box' }));
      expect(structured, operation).toMatchObject({ ok: true, exitCode: 0, truncated: false });
      expect((structured as { stdout: string }).stdout, operation).toMatch(pattern);
    }
    const status = await tool.execute(call('service-status', { host: 'box', service: 'nginx' }));
    expect((status.structured as { stdout: string }).stdout).toContain(
      'systemctl-shim status --no-pager --lines=0 -- nginx',
    );
    const logs = await tool.execute(
      call('service-logs', { host: 'box', service: 'nginx', lines: 7 }),
    );
    expect((logs.structured as { stdout: string }).stdout).toContain('--lines=7 --unit=nginx');
  });

  it('sent only the fixed command strings, and left nothing behind on the server', async () => {
    const sent = (await onServer('cat /var/log/ssh-commands')).trim().split('\n');
    expect(sent).toEqual(
      expect.arrayContaining([
        'uptime',
        'df -hP',
        'free -h',
        'cat /etc/os-release && uname -srm',
        'ss -lntu',
        'systemctl status --no-pager --lines=0 -- nginx',
        'journalctl --no-pager --output=short-iso --lines=7 --unit=nginx',
      ]),
    );
    expect(sent).toHaveLength(9);
    // No file was created in the places a write would land.
    expect(
      (
        await onServer(
          'find /home/ops /tmp /root -type f -newer /etc/passwd 2>/dev/null | grep -v authorized_keys || true',
        )
      ).trim(),
    ).toBe('');
  });

  it('refuses a service the user did not list and a shell-shaped name, before any connection', async () => {
    await onServer(': > /var/log/ssh-commands');
    await expect(
      tool.execute(call('service-status', { host: 'box', service: 'sshd' })),
    ).rejects.toThrow(/one the user listed/u);
    await expect(
      tool.execute(call('service-status', { host: 'box', service: 'nginx; touch /tmp/pwned' })),
    ).rejects.toThrow();
    await expect(tool.execute(call('uptime', { host: 'box', service: 'nginx' }))).rejects.toThrow(
      /takes no service/u,
    );
    await expect(tool.execute(call('rm -rf /', { host: 'box' }))).rejects.toThrow(
      /Unknown SSH operation/u,
    );
    expect((await onServer('cat /var/log/ssh-commands')).trim()).toBe('');
    expect((await onServer('ls /tmp/pwned 2>&1 || true')).trim()).toMatch(/No such file/u);
  });

  it('refuses a server whose key is not the pinned one, and says so without the address', async () => {
    const other = (
      await execute('ssh-keygen', [
        '-q',
        '-t',
        'ed25519',
        '-N',
        '',
        '-f',
        `${key}-other`,
        '-C',
        'x',
      ]).then(() => execute('ssh-keygen', ['-y', '-f', `${key}-other`]))
    ).stdout
      .trim()
      .split(' ')
      .slice(0, 2)
      .join(' ');
    await writeInventory({ hostKeys: [other] });
    await onServer(': > /var/log/ssh-commands');
    const failure = tool.execute(call('uptime', { host: 'box' }));
    await expect(failure).rejects.toThrow(/does not match the pinned host key/u);
    await failure.catch((error: unknown) => {
      expect((error as Error).message).not.toContain('127.0.0.1');
    });
    expect((await onServer('cat /var/log/ssh-commands')).trim()).toBe('');
    await writeInventory();
  });

  it('stops a call that hangs on an unreachable address when the person presses Stop', async () => {
    await writeInventory({ hostname: '10.255.255.1' });
    const stop = new AbortController();
    const started = Date.now();
    const pending = tool.execute(call('uptime', { host: 'box' }), stop.signal);
    setTimeout(() => {
      stop.abort();
    }, 700);
    await expect(pending).rejects.toThrow();
    // ConnectTimeout is 15 s: coming back sooner means Stop ended the process.
    expect(Date.now() - started).toBeLessThan(10_000);
    await writeInventory();
  });

  it('says plainly when the key is refused and when the server is gone', async () => {
    const stranger = path.join(base, 'stranger');
    await execute('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', stranger]);
    await writeInventory({ identityFile: stranger });
    await expect(tool.execute(call('uptime', { host: 'box' }))).rejects.toThrow(/refused the key/u);
    await writeInventory();
    await execute('docker', ['stop', '-t', '1', CONTAINER]);
    await expect(tool.execute(call('uptime', { host: 'box' }))).rejects.toThrow(
      /could not connect/u,
    );
  });
});
