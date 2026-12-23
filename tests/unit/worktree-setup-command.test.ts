import { beforeEach, describe, expect, it, vi } from 'vitest';

const dispatcher = vi.hoisted(() => ({
  dispatch: vi.fn(),
  inputs: [] as unknown[],
}));

vi.mock('../../src/services/runtime-tool-dispatcher', () => ({
  RuntimeToolDispatcher: class {
    constructor(input: unknown) {
      dispatcher.inputs.push(input);
    }
    dispatch = dispatcher.dispatch;
  },
}));

const { runWorktreeSetup, worktreeSetupCommandSchema } =
  await import('../../src/services/worktree-setup-command');

const definition = { name: 'workspace.command', version: '1.0.0' };

function host(definitions: readonly unknown[] = [definition]) {
  return {
    studio: {
      epochs: { policy: 1 },
      hooks: {},
      policy: {},
      router: { definitions: () => definitions },
    },
  } as never;
}

interface Call {
  readonly toolName: string;
  readonly arguments: Record<string, unknown>;
}

function lastCall(): Call {
  const call = dispatcher.dispatch.mock.calls.at(-1)?.[0] as Call | undefined;
  if (call === undefined) throw new Error('nothing was dispatched');
  return call;
}

beforeEach(() => {
  vi.clearAllMocks();
  dispatcher.inputs.length = 0;
});

describe('the set-up command setting', () => {
  it('takes a list of plain entries and nothing else', () => {
    expect(worktreeSetupCommandSchema.safeParse(['npm', 'ci']).success).toBe(true);
    expect(worktreeSetupCommandSchema.safeParse([]).success).toBe(true);
    expect(worktreeSetupCommandSchema.safeParse('npm ci').success).toBe(false);
    expect(worktreeSetupCommandSchema.safeParse(['npm', '']).success).toBe(false);
    expect(worktreeSetupCommandSchema.safeParse(['x'.repeat(5_000)]).success).toBe(false);
    expect(
      worktreeSetupCommandSchema.safeParse(Array.from({ length: 101 }, () => 'a')).success,
    ).toBe(false);
  });
});

describe('runWorktreeSetup', () => {
  it('runs the program and its arguments as separate entries through the ordinary command tool', async () => {
    dispatcher.dispatch.mockResolvedValue({
      status: 'succeeded',
      structured: { exitCode: 0, stdout: '', stderr: '' },
    });

    const result = await runWorktreeSetup(
      host(),
      ['npm', 'ci', '--ignore-scripts'],
      'root-one',
      new AbortController().signal,
    );

    expect(result).toEqual({ kind: 'passed' });
    const call = lastCall();
    expect(call.toolName).toBe('workspace.command');
    expect(call.arguments).toMatchObject({
      executable: 'npm',
      arguments: ['ci', '--ignore-scripts'],
      cwdRootKey: 'root-one',
      cwd: '.',
    });
    // The policy, hooks and approval of the host are the ones the dispatcher is given.
    expect(dispatcher.inputs[0]).toMatchObject({ policy: {}, hooks: {} });
  });

  it('does not run when the policy denies it', async () => {
    dispatcher.dispatch.mockResolvedValue({ status: 'denied' });

    await expect(
      runWorktreeSetup(host(), ['npm', 'ci'], 'root-one', new AbortController().signal),
    ).resolves.toEqual({ kind: 'refused' });
  });

  it('refuses an empty command and a host without the command tool, dispatching nothing', async () => {
    const signal = new AbortController().signal;

    await expect(runWorktreeSetup(host(), [], 'root-one', signal)).resolves.toEqual({
      kind: 'refused',
    });
    await expect(runWorktreeSetup(host([]), ['npm'], 'root-one', signal)).resolves.toEqual({
      kind: 'refused',
    });
    expect(dispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('reports the end of the output when the command exits with an error', async () => {
    dispatcher.dispatch.mockResolvedValue({
      status: 'succeeded',
      structured: { exitCode: 1, stdout: 'x'.repeat(1_000), stderr: 'missing package' },
    });

    const result = await runWorktreeSetup(
      host(),
      ['npm', 'ci'],
      'root-one',
      new AbortController().signal,
    );

    expect(result.kind).toBe('failed');
    if (result.kind === 'failed') {
      expect(result.detail.endsWith('missing package')).toBe(true);
      expect(result.detail.length).toBeLessThanOrEqual(300);
    }
  });

  it('reports a failure of the tool itself, and an answer it cannot read', async () => {
    const signal = new AbortController().signal;
    dispatcher.dispatch.mockResolvedValueOnce({
      status: 'timed-out',
      error: { message: 'took too long' },
    });
    await expect(runWorktreeSetup(host(), ['npm'], 'root-one', signal)).resolves.toEqual({
      kind: 'failed',
      detail: 'took too long',
    });

    dispatcher.dispatch.mockResolvedValueOnce({ status: 'succeeded', structured: { nope: true } });
    await expect(runWorktreeSetup(host(), ['npm'], 'root-one', signal)).resolves.toMatchObject({
      kind: 'failed',
    });
  });

  it('stops when the run is cancelled', async () => {
    const controller = new AbortController();
    dispatcher.dispatch.mockImplementation(async () => {
      controller.abort();
      return { status: 'succeeded', structured: { exitCode: 0 } };
    });

    await expect(
      runWorktreeSetup(host(), ['npm'], 'root-one', controller.signal),
    ).rejects.toThrow();
  });
});
