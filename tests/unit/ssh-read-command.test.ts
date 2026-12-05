import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { inheritedEnvironment } from '../../src/core/inherited-environment';
import {
  isSshRemoteOperation,
  sshArguments,
  sshKnownHosts,
  sshRemoteCommand,
} from '../../src/core/ssh-read-command';
import { parseSshInventory } from '../../src/core/ssh-read-inventory';
import { trustedExecutable } from '../../src/infrastructure/spawn-from-path';

import type { SshHost } from '../../src/core/ssh-read.types';

function publicKey(type: string): string {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(type.length);
  const blob = Buffer.concat([length, Buffer.from(type), Buffer.alloc(32, 7)]);
  return `${type} ${blob.toString('base64')}`;
}

const identityFile = path.join(tmpdir(), 'claw key dir', 'id_test');
const host: SshHost = {
  name: 'web',
  hostname: 'server.invalid',
  port: 2222,
  user: 'ops',
  identityFile,
  hostKeys: [publicKey('ssh-ed25519'), publicKey('ssh-rsa')],
  services: ['nginx', 'app@1.service'],
};

const inventory = (change: Record<string, unknown>): string =>
  JSON.stringify({ version: 1, enabled: true, hosts: [{ ...host, ...change }] });

function findSsh(): string | undefined {
  try {
    return trustedExecutable('ssh', tmpdir(), inheritedEnvironment(process.env));
  } catch {
    return undefined;
  }
}

describe('ssh inventory', () => {
  it('reads a valid host and fills the default port', () => {
    const parsed = parseSshInventory(inventory({ port: undefined, hostname: '2001:db8::1' }));
    expect(parsed.hosts[0]?.port).toBe(22);
  });

  it.each([
    ['hostname', '-oProxyCommand=calc'],
    ['hostname', 'a b'],
    ['hostname', 'user@host'],
    ['user', '-l'],
    ['user', 'a;id'],
    ['name', '../x'],
    ['port', 70_000],
    ['identityFile', 'relative/key'],
    ['identityFile', `${identityFile}%d`],
    ['identityFile', `${identityFile}\${HOME}`],
    ['hostKeys', []],
    ['hostKeys', ['ssh-ed25519 AAAAAAAAAAAAAAAAAAAAAAAA']],
    ['hostKeys', [`${publicKey('ssh-ed25519')}\n* ${publicKey('ssh-rsa')}`]],
    ['services', ['a;reboot']],
    ['services', ['-h']],
    ['proxyCommand', 'calc'],
  ])('refuses a bad %s without echoing it', (field, value) => {
    expect(() => parseSshInventory(inventory({ [field]: value }))).toThrow(/invalid at: hosts/u);
  });

  it('refuses broken JSON and duplicate names', () => {
    expect(() => parseSshInventory('{')).toThrow(/not valid JSON/u);
    const twice = JSON.stringify({ version: 1, enabled: true, hosts: [host, host] });
    expect(() => parseSshInventory(twice)).toThrow(/invalid at/u);
  });
});

describe('ssh remote commands', () => {
  it('builds only the fixed commands', () => {
    expect(sshRemoteCommand(host, 'disk', undefined, undefined)).toBe('df -hP');
    expect(sshRemoteCommand(host, 'service-logs', 'app@1.service', 20)).toBe(
      'journalctl --no-pager --output=short-iso --lines=20 --unit=app@1.service',
    );
    expect(sshRemoteCommand(host, 'service-logs', 'nginx', undefined)).toContain('--lines=100');
    expect(sshRemoteCommand(host, 'service-status', 'nginx', undefined)).toMatch(/-- nginx$/u);
    expect(isSshRemoteOperation('uptime')).toBe(true);
    expect(isSshRemoteOperation('toString')).toBe(false);
  });

  it.each(['nginx; id', '$(id)', 'sshd', '--help', undefined])(
    'refuses the unlisted service %s',
    (service) => {
      expect(() => sshRemoteCommand(host, 'service-status', service, undefined)).toThrow(/listed/u);
    },
  );

  it('refuses arguments an operation does not take', () => {
    expect(() => sshRemoteCommand(host, 'uptime', 'nginx', undefined)).toThrow(/no service/u);
    expect(() => sshRemoteCommand(host, 'service-status', 'nginx', 3)).toThrow(/no lines/u);
  });
});

describe('ssh arguments', () => {
  const knownHosts = path.join(tmpdir(), 'claw known', 'known_hosts');
  const built = sshArguments(host, knownHosts, 'uptime');
  const ssh = findSsh();

  it('ends the options before the address and the command', () => {
    expect(built.slice(-3)).toEqual(['--', 'server.invalid', 'uptime']);
    expect(built.slice(0, 3)).toEqual(['-F', 'none', '-T']);
    expect(built).toContain('HostKeyAlgorithms=ssh-ed25519,rsa-sha2-512,rsa-sha2-256');
    expect(sshKnownHosts(host).split('\n')[0]).toMatch(/^claw-web ssh-ed25519 /u);
  });

  it('refuses a known-hosts path ssh would expand', () => {
    expect(() => sshArguments(host, '/tmp/%h', 'uptime')).toThrow(/expand/u);
  });

  // `-G` prints the effective configuration and exits without connecting.
  it.skipIf(ssh === undefined)('is read by the real ssh as hardened', () => {
    const output = execFileSync(ssh ?? '', ['-G', ...built], {
      env: inheritedEnvironment(process.env),
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const lines = output.split(/\r?\n/u);
    for (const expected of [
      'batchmode yes',
      'forwardagent no',
      'forwardx11 no',
      'clearallforwardings yes',
      'permitlocalcommand no',
      'passwordauthentication no',
      'kbdinteractiveauthentication no',
      'identitiesonly yes',
      'identityagent none',
      'preferredauthentications publickey',
      'globalknownhostsfile none',
      'hostkeyalias claw-web',
      'requesttty false',
      'user ops',
      'port 2222',
      'hostname server.invalid',
    ]) {
      expect(lines).toContain(expected);
    }
    expect(lines.some((line) => /^stricthostkeychecking (?:true|yes)$/u.test(line))).toBe(true);
    expect(lines.some((line) => /^controlmaster (?:false|no)$/u.test(line))).toBe(true);
    expect(lines.filter((line) => /^proxy(?:command|jump) /u.test(line))).toEqual([]);
    // Only the pinned key file: none of ssh's default identities.
    expect(lines.filter((line) => line.startsWith('identityfile '))).toEqual([
      `identityfile ${identityFile.replaceAll('\\', '/')}`,
    ]);
  });
});
