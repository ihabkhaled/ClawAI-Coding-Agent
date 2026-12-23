import { describe, expect, it } from 'vitest';

import {
  egressEnvironment,
  hasDomainRules,
  hasOpenNetwork,
  usesEgressProxy,
} from '../../src/core/command-sandbox-egress';
import {
  bubblewrapArguments,
  seatbeltProfile,
  wrapForSandbox,
} from '../../src/core/command-sandbox-wrappers';

import type {
  CommandSandboxHost,
  CommandSandboxLaunch,
  CommandSandboxSettings,
  SandboxEgressRoute,
} from '../../src/core/command-sandbox.types';

const host: CommandSandboxHost = {
  platform: 'linux',
  bubblewrap: true,
  sandboxExec: false,
  docker: false,
  homeDirectory: '/home/dev',
  temporaryDirectories: ['/tmp'],
  existingCredentialPaths: [],
};
const launch: CommandSandboxLaunch = {
  executable: '/usr/bin/npm',
  arguments: ['install', '--flag'],
  cwd: '/w',
  workspaceRoot: '/w',
  declaredEnvironment: {},
};
const settings = (overrides: Partial<CommandSandboxSettings> = {}): CommandSandboxSettings => ({
  mode: 'auto',
  dockerImage: '',
  allowNetwork: true,
  allowedHosts: [],
  ...overrides,
});
const socket: SandboxEgressRoute = {
  kind: 'socket',
  directory: '/tmp/clawai-egress-x',
  socketPath: '/tmp/clawai-egress-x/proxy.sock',
  relayExecutable: '/usr/bin/node',
};

describe('domain rules', () => {
  it('exist only when the network is on and a list is not empty', () => {
    expect(hasDomainRules(settings())).toBe(false);
    expect(hasOpenNetwork(settings())).toBe(true);
    expect(hasDomainRules(settings({ allowedHosts: ['a.example'] }))).toBe(true);
    expect(hasOpenNetwork(settings({ allowedHosts: ['a.example'] }))).toBe(false);
    expect(hasOpenNetwork(settings({ deniedHosts: ['a.example'] }))).toBe(false);
    expect(hasDomainRules(settings({ allowNetwork: false, allowedHosts: ['a.example'] }))).toBe(
      false,
    );
  });

  it('are enforced by the proxy for the two OS sandboxes and not for docker', () => {
    const ruled = settings({ deniedHosts: ['a.example'] });
    expect(usesEgressProxy('bubblewrap', ruled)).toBe(true);
    expect(usesEgressProxy('seatbelt', ruled)).toBe(true);
    expect(usesEgressProxy('docker', ruled)).toBe(false);
  });
});

describe('bubblewrap with an egress route', () => {
  const argv = bubblewrapArguments(launch, host, true, socket);

  it('keeps the network unshared even when the caller says it is allowed', () => {
    expect(argv).toContain('--unshare-all');
    expect(argv).not.toContain('--share-net');
  });

  it('hides host sockets before the workspace is bound and mounts the proxy socket after it', () => {
    const run = argv.indexOf('/run');
    const workspace = argv.lastIndexOf('--bind');
    const relay = argv.indexOf('/tmp/clawai-egress-x');
    expect(argv[run - 1]).toBe('--tmpfs');
    expect(run).toBeLessThan(workspace);
    expect(relay).toBeGreaterThan(workspace);
    expect(argv[relay - 1]).toBe('--ro-bind');
  });

  it('starts the command through the relay with its arguments untouched', () => {
    const inner = argv.slice(argv.indexOf('/usr/bin/node'));
    expect(inner[1]).toBe('-e');
    expect(inner.slice(3)).toEqual([
      '--',
      '/tmp/clawai-egress-x/proxy.sock',
      '3128',
      '/usr/bin/npm',
      'install',
      '--flag',
    ]);
  });

  it('adds no relay for a command with no route', () => {
    const plain = bubblewrapArguments(launch, host, false);
    expect(plain).not.toContain('--setenv');
    expect(plain.slice(-4)).toEqual(['--', '/usr/bin/npm', 'install', '--flag']);
  });
});

describe('seatbelt with an egress route', () => {
  it('allows one outbound port on this machine and nothing else', () => {
    const profile = seatbeltProfile(launch, host, true, { kind: 'loopback', port: 41_234 });
    expect(profile).toContain('(allow network-outbound (remote ip "localhost:41234"))');
    expect(profile).not.toContain('(allow network*)');
  });
});

describe('wrapForSandbox', () => {
  it('never opens the network for domain rules, even if the route is missing', () => {
    const ruled = settings({ allowedHosts: ['a.example'] });
    expect(wrapForSandbox('bubblewrap', launch, host, ruled).arguments).not.toContain(
      '--share-net',
    );
    expect(wrapForSandbox('seatbelt', launch, host, ruled).arguments.join('\n')).not.toContain(
      'network',
    );
  });

  it('points programs at the relay or at the proxy, by route', () => {
    expect(wrapForSandbox('bubblewrap', launch, host, settings()).environment).toBeUndefined();
    expect(egressEnvironment(socket).https_proxy).toBe('http://127.0.0.1:3128');
    expect(egressEnvironment({ kind: 'loopback', port: 5 }).HTTP_PROXY).toBe('http://127.0.0.1:5');
  });
});
