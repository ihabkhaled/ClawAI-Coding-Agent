import { describe, expect, it, vi } from 'vitest';

import { lifecycleHookSchema } from '../../src/core/lifecycle-hook';
import { LifecycleHookService } from '../../src/services/lifecycle-hook-service';

import type { LifecycleHook } from '../../src/core/lifecycle-hook.types';
import type { HookRunResult } from '../../src/services/lifecycle-hook.types';

function hook(overrides: Partial<LifecycleHook> = {}): LifecycleHook {
  return lifecycleHookSchema.parse({ event: 'before-tool', command: 'guard', ...overrides });
}

function service(
  hooks: LifecycleHook[],
  result: HookRunResult | (() => Promise<HookRunResult>) = { exitCode: 0, timedOut: false },
  trusted = true,
) {
  const run = vi.fn(async () => (typeof result === 'function' ? result() : result));
  const log = vi.fn();
  return {
    run,
    log,
    subject: new LifecycleHookService({
      runner: { run },
      hooks: () => hooks,
      trusted: () => trusted,
      log,
    }),
  };
}

describe('LifecycleHookService', () => {
  it('runs nothing in an untrusted workspace', async () => {
    const { subject, run } = service([hook()], { exitCode: 0, timedOut: false }, false);

    await expect(subject.run('before-tool', 'workspace.files')).resolves.toMatchObject({
      blocked: false,
    });
    expect(run).not.toHaveBeenCalled();
  });

  it('runs a matching hook', async () => {
    const { subject, run } = service([hook()]);

    await subject.run('before-tool', 'workspace.files');

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('blocks the call when a blocking hook refuses', async () => {
    const { subject } = service([hook({ blocking: true })], { exitCode: 1, timedOut: false });

    await expect(subject.run('before-tool', 'workspace.files')).resolves.toEqual({
      blocked: true,
      reason: 'refused',
    });
  });

  it('stops at the first refusal rather than running the rest', async () => {
    const { subject, run } = service(
      [hook({ blocking: true, command: 'first' }), hook({ blocking: true, command: 'second' })],
      { exitCode: 1, timedOut: false },
    );

    await subject.run('before-tool', 'workspace.files');

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('lets a failing advisory hook through', async () => {
    const { subject } = service([hook()], { exitCode: 1, timedOut: false });

    await expect(subject.run('before-tool', 'workspace.files')).resolves.toMatchObject({
      blocked: false,
      reason: 'advisory-failure',
    });
  });

  it('refuses the call when a blocking hook hangs, and logs it', async () => {
    const { subject, log } = service([hook({ blocking: true })], {
      exitCode: undefined,
      timedOut: true,
    });

    await expect(subject.run('before-tool', 'workspace.files')).resolves.toEqual({
      blocked: true,
      reason: 'timed-out',
    });
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('refuses the call when a blocking hook could not start', async () => {
    const { subject, log } = service([hook({ blocking: true })], async () => {
      throw new Error('ENOENT');
    });

    await expect(subject.run('before-tool', 'workspace.files')).resolves.toEqual({
      blocked: true,
      reason: 'crashed',
    });
    expect(log).toHaveBeenCalled();
  });

  it('lets the call through when an advisory hook could not start', async () => {
    const { subject } = service([hook()], async () => {
      throw new Error('ENOENT');
    });

    await expect(subject.run('before-tool', 'workspace.files')).resolves.toEqual({
      blocked: false,
      reason: 'advisory-failure',
    });
  });

  it('ignores hooks attached to another event', async () => {
    const { subject, run } = service([hook({ event: 'run-end' })]);

    await subject.run('run-start');

    expect(run).not.toHaveBeenCalled();
  });

  it('gives the hook the event as one line of JSON on its input', async () => {
    const { subject, run } = service([hook({ event: 'approval-requested' })]);

    await subject.emit({
      event: 'approval-requested',
      toolName: 'workspace.command',
      effect: 'local-mutation',
      risk: 'R2',
    });

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'guard',
        input:
          '{"schemaVersion":1,"event":"approval-requested","toolName":"workspace.command","effect":"local-mutation","risk":"R2"}\n',
      }),
      undefined,
    );
  });

  it('narrows an approval hook by its tool glob', async () => {
    const { subject, run } = service([
      hook({ event: 'approval-requested', toolGlob: 'runtime.*', blocking: true }),
    ]);

    await subject.emit({
      event: 'approval-requested',
      toolName: 'workspace.command',
      effect: 'local-mutation',
      risk: 'R2',
    });

    expect(run).not.toHaveBeenCalled();
  });

  it('never blocks an event that has already happened', async () => {
    const { subject } = service([hook({ event: 'interrupt', blocking: true })], {
      exitCode: 1,
      timedOut: false,
    });

    await expect(subject.emit({ event: 'interrupt', reason: 'user' })).resolves.toEqual({
      blocked: false,
      reason: 'advisory-failure',
    });
  });

  it('runs no new event hook in an untrusted workspace', async () => {
    const { subject, run } = service(
      [hook({ event: 'sub-agent-start', blocking: true })],
      { exitCode: 1, timedOut: false },
      false,
    );

    await expect(
      subject.emit({ event: 'sub-agent-start', subAgentId: 'reviewer' }),
    ).resolves.toMatchObject({ blocked: false });
    expect(run).not.toHaveBeenCalled();
  });
});
