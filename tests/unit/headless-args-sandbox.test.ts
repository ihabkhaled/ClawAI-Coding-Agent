import { describe, expect, it, vi } from 'vitest';

import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { startHeadlessSandbox } from '../../src/headless/headless-sandbox';

import type { AgentCommandSandbox } from '../../src/sdk/command-confinement.types';

function parse(...argv: string[]) {
  return parseHeadlessArgs(['-p', 'task', ...argv], {}, '/work');
}

function sandboxOf(...argv: string[]) {
  const result = parse(...argv);
  if (result.kind !== 'run') throw new Error(`expected a run, got ${JSON.stringify(result)}`);
  return result.invocation.sandbox;
}

function usage(...argv: string[]): string {
  const result = parse(...argv);
  if (result.kind !== 'usage') throw new Error(`expected usage, got ${result.kind}`);
  return result.message;
}

describe('--sandbox', () => {
  it('is absent by default and for off', () => {
    expect(sandboxOf()).toBeUndefined();
    expect(sandboxOf('--sandbox', 'off')).toBeUndefined();
  });

  it('keeps the network off unless it is asked for', () => {
    expect(sandboxOf('--sandbox', 'auto')).toMatchObject({ mode: 'auto', allowNetwork: false });
    expect(sandboxOf('--sandbox', 'auto', '--sandbox-allow-network')).toMatchObject({
      allowNetwork: true,
    });
  });

  it('turns the network on for the named hosts, repeated or comma separated', () => {
    expect(
      sandboxOf(
        '--sandbox',
        'auto',
        '--sandbox-allow-host',
        'registry.npmjs.org,*.example.com',
        '--sandbox-deny-host',
        'bad.example.com',
      ),
    ).toMatchObject({
      allowNetwork: true,
      allowedHosts: ['registry.npmjs.org', '*.example.com'],
      deniedHosts: ['bad.example.com'],
    });
  });

  it('names an unknown mode, a bad host and an empty list', () => {
    expect(usage('--sandbox', 'jail')).toContain('must be one of');
    expect(usage('--sandbox', 'auto', '--sandbox-allow-host', 'https://x.example/y')).toContain(
      'Allowed hosts are not usable',
    );
    expect(usage('--sandbox', 'auto', '--sandbox-allow-host', ',')).toContain('need a host name');
  });

  it('refuses a restriction that nothing would apply', () => {
    expect(usage('--sandbox-deny-host', 'bad.example')).toContain('need --sandbox');
    expect(usage('--sandbox', 'off', '--sandbox-image', 'node:22')).toContain('need --sandbox');
  });
});

describe('startHeadlessSandbox', () => {
  const sandbox = (name: 'none' | 'bubblewrap'): AgentCommandSandbox => ({
    report: { sandbox: name, filesystem: 'unconfined', network: 'on', detail: 'the detail' },
    bind: () => undefined,
    close: () => Promise.resolve(),
  });

  it('does nothing when no sandbox was asked for', async () => {
    const stderr = vi.fn();
    expect(await startHeadlessSandbox(undefined, { stderr })).toBeUndefined();
    expect(stderr).not.toHaveBeenCalled();
  });

  it('warns on stderr when auto found nothing, and only then', async () => {
    const stderr = vi.fn();
    await startHeadlessSandbox({ mode: 'auto' }, { stderr }, () =>
      Promise.resolve(sandbox('none')),
    );
    expect(stderr).toHaveBeenLastCalledWith('[sandbox] WARNING: not sandboxed. the detail\n');
    await startHeadlessSandbox({ mode: 'auto' }, { stderr }, () =>
      Promise.resolve(sandbox('bubblewrap')),
    );
    expect(stderr).toHaveBeenLastCalledWith('[sandbox] the detail\n');
  });

  it('returns the reason when the sandbox cannot start, so the run stops', async () => {
    const outcome = await startHeadlessSandbox({ mode: 'docker' }, { stderr: vi.fn() }, () =>
      Promise.reject(new Error('SANDBOX_UNAVAILABLE: no docker')),
    );
    expect(outcome).toBe('--sandbox: SANDBOX_UNAVAILABLE: no docker');
  });
});
