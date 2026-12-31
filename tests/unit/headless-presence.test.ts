import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runHeadlessCli } from '../../src/headless/headless-cli';
import { childConfig } from '../../src/sdk/agent-team-child';
import { createAgent } from '../../src/sdk/create-agent';
import { ANSWERED, COMPLETED } from '../helpers/scripted-runs';

import type { HeadlessStreamEvent } from '../../src/headless/headless-session.types';
import type { RuntimeTransportPort } from '../../src/sdk/agent-sdk.types';

/** A transport whose run stays open until `finish` is called. */
function openRun() {
  let finish: () => void = () => undefined;
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const heartbeat = vi.fn((_token: string, _signal: AbortSignal) => Promise.resolve());
  const transport: RuntimeTransportPort = {
    signIn: () => Promise.resolve('signed-in-token'),
    heartbeat,
    createThread: () => Promise.resolve('thread-1'),
    startRun: () => Promise.resolve({ runId: 'run-1', generation: 'g' }),
    submitResult: () => Promise.resolve({}),
    events: async function* stream(): AsyncGenerator<HeadlessStreamEvent> {
      await done;
      yield ANSWERED;
      yield COMPLETED;
    },
  };
  return {
    transport,
    heartbeat,
    finish: () => {
      finish();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const io = { stdout: () => undefined, stderr: () => undefined };
const environment = { CLAW_EMAIL: 'person@claw.test', CLAW_PASSWORD: 'not-a-real-password' };

describe('presence during a headless run', () => {
  it('beats at sign-in and every minute while an interactive run lasts, then stops', async () => {
    const run = openRun();
    const finished = runHeadlessCli(['-p', 'task'], environment, io, {
      cwd: process.cwd(),
      transport: run.transport,
      sessions: { latest: () => Promise.resolve(undefined), remember: () => Promise.resolve() },
      interactive: true,
    });
    await vi.waitFor(() => {
      expect(run.heartbeat).toHaveBeenCalledTimes(1);
    });
    expect(run.heartbeat.mock.calls[0]?.[0]).toBe('signed-in-token');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(run.heartbeat).toHaveBeenCalledTimes(3);

    run.finish();
    await expect(finished).resolves.toBe(0);

    await vi.advanceTimersByTimeAsync(600_000);
    expect(run.heartbeat).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['an unattended CLI run', false],
    ['a CLI run that does not say', undefined],
  ])('sends nothing for %s', async (_label, interactive) => {
    const run = openRun();
    const finished = runHeadlessCli(['-p', 'task'], environment, io, {
      cwd: process.cwd(),
      transport: run.transport,
      sessions: { latest: () => Promise.resolve(undefined), remember: () => Promise.resolve() },
      ...(interactive === undefined ? {} : { interactive }),
    });
    await vi.advanceTimersByTimeAsync(180_000);
    run.finish();
    await finished;

    expect(run.heartbeat).not.toHaveBeenCalled();
  });

  it('sends nothing from the SDK unless the embedder asks for it', async () => {
    const run = openRun();
    const finished = createAgent({
      auth: { token: 'token-under-test' },
      workspaceRoot: process.cwd(),
      transport: run.transport,
    }).run('task');
    await vi.advanceTimersByTimeAsync(180_000);
    run.finish();
    await finished;

    expect(run.heartbeat).not.toHaveBeenCalled();
  });

  it('is one heartbeat for parallel agents of the same sign-in', async () => {
    const first = openRun();
    const second = openRun();
    const auth = { token: 'token-under-test' };
    const base = { auth, workspaceRoot: process.cwd(), reportPresence: true };
    const runs = [
      createAgent({ ...base, transport: first.transport }).run('a'),
      createAgent({ ...base, transport: second.transport }).run('b'),
    ];
    await vi.advanceTimersByTimeAsync(60_000);

    expect(first.heartbeat.mock.calls.length + second.heartbeat.mock.calls.length).toBe(2);

    first.finish();
    second.finish();
    await Promise.all(runs);
    const total = first.heartbeat.mock.calls.length + second.heartbeat.mock.calls.length;
    await vi.advanceTimersByTimeAsync(600_000);
    expect(first.heartbeat.mock.calls.length + second.heartbeat.mock.calls.length).toBe(total);
  });

  it('never fails a run or prints anything when the heartbeat is refused', async () => {
    const run = openRun();
    run.heartbeat.mockRejectedValue(Object.assign(new Error('nope'), { status: 503 }));
    const written: string[] = [];
    const finished = runHeadlessCli(
      ['-p', 'task'],
      environment,
      { stdout: (text) => written.push(text), stderr: (text) => written.push(text) },
      {
        cwd: process.cwd(),
        transport: run.transport,
        sessions: { latest: () => Promise.resolve(undefined), remember: () => Promise.resolve() },
        interactive: true,
      },
    );
    await vi.advanceTimersByTimeAsync(600_000);
    run.finish();

    await expect(finished).resolves.toBe(0);
    expect(written.join('')).not.toContain('nope');
    expect(written.join('')).not.toMatch(/heartbeat|presence/iu);
  });
});

describe('presence in a team', () => {
  const parent = {
    auth: { email: 'person@claw.test', password: 'not-a-real-password' },
    workspaceRoot: process.cwd(),
    permissions: { allow: ['read' as const] },
    reportPresence: true,
  };
  const child = (token: string | undefined) =>
    childConfig({
      parent,
      link: {} as never,
      grant: { granted: ['read'], httpAllowHosts: [], browserAllowHosts: [] } as never,
      request: {} as never,
      root: process.cwd(),
      token,
    });

  it('is kept by an orchestrated agent, which shares the one sign-in and its heartbeat', () => {
    expect(child(undefined).reportPresence).toBe(true);
    expect(child(undefined).auth).toBe(parent.auth);
  });

  it('is not repeated by a sub-agent of a run that already reports it', () => {
    expect(child('live-token').reportPresence).toBeUndefined();
  });
});
