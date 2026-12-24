import { describe, expect, it } from 'vitest';

import { detectSandboxBlock } from '../../src/core/command-sandbox-blocked';

import type { CommandSandboxReport } from '../../src/core/command-sandbox.types';

const sandboxed: CommandSandboxReport = {
  sandbox: 'bubblewrap',
  filesystem: 'workspace',
  network: 'off',
  detail: 'x',
};
const unconfined: CommandSandboxReport = {
  sandbox: 'none',
  filesystem: 'unconfined',
  network: 'on',
  detail: 'x',
};

describe('detectSandboxBlock', () => {
  it.each([
    ['npm error code EAI_AGAIN'],
    ["fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com"],
    ['curl: (6) Could not resolve host: example.com'],
    ['connect ENETUNREACH 1.2.3.4:443'],
    ['Temporary failure in name resolution'],
  ])('names the network when the network is off: %s', (text) => {
    const found = detectSandboxBlock(sandboxed, 1, text);
    expect(found?.kind).toBe('network');
    expect(found?.note).toContain('only they can change it');
    expect(found?.note).toContain('will not');
  });

  it('names a refused write', () => {
    expect(
      detectSandboxBlock(sandboxed, 1, "touch: cannot touch '/etc/x': Read-only file system")?.kind,
    ).toBe('write');
  });

  it('names a sandbox that could not start', () => {
    expect(
      detectSandboxBlock(sandboxed, 1, 'bwrap: No permissions to create new namespace')?.kind,
    ).toBe('start');
  });

  it('says nothing for a success, even with matching words in the output', () => {
    expect(
      detectSandboxBlock(sandboxed, 0, 'Could not resolve host in a log line'),
    ).toBeUndefined();
  });

  it('never blames a sandbox that did not confine the command', () => {
    expect(detectSandboxBlock(unconfined, 1, 'Could not resolve host: a.b')).toBeUndefined();
  });

  it('does not blame the network when it was allowed', () => {
    const open: CommandSandboxReport = { ...sandboxed, network: 'on' };
    expect(detectSandboxBlock(open, 1, 'Could not resolve host: a.b')).toBeUndefined();
  });

  it('does not blame a write when the filesystem was not confined', () => {
    const wide: CommandSandboxReport = { ...sandboxed, filesystem: 'unconfined' };
    expect(detectSandboxBlock(wide, 1, 'Read-only file system')).toBeUndefined();
  });

  it('leaves an ordinary failure alone', () => {
    expect(detectSandboxBlock(sandboxed, 2, 'tests failed: 3')).toBeUndefined();
    expect(detectSandboxBlock(sandboxed, null, 'killed')).toBeUndefined();
  });
});
