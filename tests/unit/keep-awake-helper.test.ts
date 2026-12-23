import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const launcher = vi.hoisted(() => ({ spawn: vi.fn(), find: vi.fn() }));

vi.mock('../../src/infrastructure/spawn-from-path', () => ({
  spawnFromPath: launcher.spawn,
  trustedExecutable: launcher.find,
}));

import { keepAwakeCommand, startKeepAwake } from '../../src/infrastructure/keep-awake-helper';

const find = (name: string): string => `/usr/bin/${name}`;

class FakeChild extends EventEmitter {
  readonly kill = vi.fn();
  readonly stdin = Object.assign(new EventEmitter(), { end: vi.fn() });
}

describe('keepAwakeCommand', () => {
  it('ties the macOS helper to this process', () => {
    expect(keepAwakeCommand('darwin', {}, find)).toEqual({
      executable: '/usr/bin/caffeinate',
      arguments: ['-i', '-w', String(process.pid)],
      endsWithInput: false,
    });
  });

  it('holds the Linux lock with a program that ends with our pipe', () => {
    const command = keepAwakeCommand('linux', {}, find);

    expect(command?.executable).toBe('/usr/bin/systemd-inhibit');
    expect(command?.arguments.at(-1)).toBe('/usr/bin/cat');
    expect(command?.arguments).toContain('--what=idle');
    expect(command?.endsWithInput).toBe(true);
  });

  it('starts the Windows PowerShell of the system folder, never one from PATH', () => {
    const search = vi.fn(find);
    const command = keepAwakeCommand('win32', { SystemRoot: 'D:\\Win' }, search);

    expect(command?.executable).toBe('D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    expect(command?.arguments).toContain('-NoProfile');
    expect(command?.arguments.at(-1)).toContain('SetThreadExecutionState');
    expect(command?.arguments.at(-1)).toContain('$env:CLAWAI_KEEP_AWAKE_OWNER');
    expect(search).not.toHaveBeenCalled();
  });

  it('has no helper for other systems', () => {
    expect(keepAwakeCommand('freebsd', {}, find)).toBeUndefined();
  });
});

describe.skipIf(!['darwin', 'linux', 'win32'].includes(process.platform))('startKeepAwake', () => {
  let child = new FakeChild();

  beforeEach(() => {
    vi.clearAllMocks();
    child = new FakeChild();
    launcher.spawn.mockImplementation(() => child);
    launcher.find.mockImplementation(find);
  });

  it('starts hidden, without a shell, outside the project', () => {
    startKeepAwake(vi.fn());

    expect(launcher.spawn.mock.calls[0]?.[2]).toMatchObject({
      cwd: tmpdir(),
      shell: false,
      windowsHide: true,
      env: { CLAWAI_KEEP_AWAKE_OWNER: String(process.pid) },
    });
  });

  it('kills the helper once and does not report that as a failure', () => {
    const ended = vi.fn();
    const handle = startKeepAwake(ended);
    handle.release();
    handle.release();
    child.emit('exit', null);

    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(child.stdin.end).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
  });

  it('reports a helper that stopped by itself once', () => {
    const ended = vi.fn();
    const handle = startKeepAwake(ended);
    child.emit('error', new Error('blocked'));
    child.emit('exit', 1);
    handle.release();

    expect(ended).toHaveBeenCalledTimes(1);
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('throws when the program is missing', () => {
    launcher.spawn.mockImplementation(() => {
      throw new Error('not found');
    });

    expect(() => startKeepAwake(vi.fn())).toThrow('not found');
  });
});
