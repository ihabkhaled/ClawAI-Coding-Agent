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

vi.mock('node-pty', () => ({ spawn }));
vi.mock('@homebridge/node-pty-prebuilt-multiarch', () => ({ spawn }));
vi.mock('vscode', () => ({
  EventEmitter: class {
    readonly event = vi.fn();
    readonly fire = vi.fn();
    readonly dispose = vi.fn();
  },
  window: { createTerminal: () => ({ show: vi.fn(), dispose: vi.fn() }) },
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
