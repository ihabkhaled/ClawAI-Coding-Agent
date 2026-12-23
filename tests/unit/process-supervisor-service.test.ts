import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const spawn = vi.hoisted(() =>
  vi.fn((_file: string, _args: readonly string[], _options: { env: Record<string, string> }) => ({
    pid: 4242,
    onData: vi.fn(),
    onExit: vi.fn(),
    kill: vi.fn(),
    write: vi.fn(),
    resize: vi.fn(),
  })),
);

const createTerminal = vi.hoisted(() =>
  vi.fn((_options: { pty: { close: () => void } }) => ({ show: vi.fn(), dispose: vi.fn() })),
);

vi.mock('node-pty', () => ({ spawn }));
vi.mock('@homebridge/node-pty-prebuilt-multiarch', () => ({ spawn }));
vi.mock('vscode', () => ({
  EventEmitter: class {
    readonly event = vi.fn();
    readonly fire = vi.fn();
    readonly dispose = vi.fn();
  },
  window: { createTerminal },
}));

import { ProcessSupervisorService } from '../../src/services/process-supervisor-service';

const request = (overrides: Record<string, unknown> = {}) => ({
  ownerId: 'owner-0001',
  runId: 'runtime-0001',
  targetId: 'target:workspace',
  executablePath: process.execPath,
  arguments: ['--version'],
  cwd: path.dirname(process.execPath),
  title: 'node',
  ...overrides,
});

describe('ProcessSupervisorService launch', () => {
  beforeEach(() => {
    vi.stubEnv('NoDefaultCurrentDirectoryInExePath', '1');
    vi.stubEnv('CLAW_PARENT_ONLY', 'parent-value');
    spawn.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('keeps the planted-program protection when the declared environment is empty', async () => {
    await new ProcessSupervisorService().create(request({ environment: {} }));

    const env = spawn.mock.calls[0]?.[2].env;
    expect(env).toHaveProperty('NoDefaultCurrentDirectoryInExePath', '1');
    expect(env).not.toHaveProperty('CLAW_PARENT_ONLY');
  });

  it('adds declared variables and drops relative PATH entries', async () => {
    const absolute = path.dirname(process.execPath);

    await new ProcessSupervisorService().create(
      request({ environment: { MODE: 'dev', PATH: ['.', absolute].join(path.delimiter) } }),
    );

    expect(spawn.mock.calls[0]?.[2].env).toMatchObject({ MODE: 'dev', PATH: absolute });
  });

  it.each(['node', './node', 'bin/tool'])('refuses the relative program %s', async (program) => {
    await expect(
      new ProcessSupervisorService().create(request({ executablePath: program })),
    ).rejects.toThrow(/absolute path/u);
    expect(spawn).not.toHaveBeenCalled();
  });
});

describe('ProcessSupervisorService listing', () => {
  const realPlatform = process.platform;

  beforeEach(() => {
    spawn.mockClear();
    createTerminal.mockClear();
  });
  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: realPlatform });
  });

  /** Reports the exit of the most recently started process. */
  function exitLast(): void {
    const onExit = spawn.mock.results.at(-1)?.value.onExit;
    const listener = onExit?.mock.calls[0]?.[0] as
      ((event: { exitCode: number; signal?: number }) => void) | undefined;
    listener?.({ exitCode: 0 });
  }

  it('lists a process with its title and follows its life', async () => {
    const service = new ProcessSupervisorService();
    const heard = vi.fn();
    const leave = service.subscribe(heard);

    const receipt = await service.create(request());
    expect(service.list()).toEqual([{ receipt, title: 'node', lifecycle: 'running' }]);
    expect(heard).toHaveBeenCalledTimes(1);

    exitLast();
    expect(service.list()[0]?.lifecycle).toBe('exited');
    expect(heard).toHaveBeenCalledTimes(2);

    leave();
    service.dispose();
    expect(service.list()).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('shows the terminal, and says when the user has closed it', async () => {
    const service = new ProcessSupervisorService();
    const receipt = await service.create(request());

    expect(service.reveal(receipt)).toBe(true);
    createTerminal.mock.calls[0]?.[0].pty.close();
    expect(service.reveal(receipt)).toBe(false);
  });

  it('refuses to show a process for a receipt it did not issue', async () => {
    const service = new ProcessSupervisorService();
    const receipt = await service.create(request());

    expect(() => service.reveal({ ...receipt, pid: 1 })).toThrow(/stale or not owned/u);
  });

  it.each([
    ['win32', []],
    ['linux', ['SIGTERM']],
  ] as const)('stops a process on %s with a signal it accepts', async (platform, args) => {
    const service = new ProcessSupervisorService();
    const receipt = await service.create(request());
    Object.defineProperty(process, 'platform', { value: platform });

    const stopping = service.terminate(receipt);
    exitLast();
    await stopping;

    const kill = spawn.mock.results.at(-1)?.value.kill;
    expect(kill?.mock.calls).toEqual([args]);
  });
});
