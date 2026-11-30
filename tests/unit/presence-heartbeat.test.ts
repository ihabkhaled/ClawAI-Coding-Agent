import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sendPresence } from '../../src/backend/presence-client';
import { ExtensionState, type ExtensionSnapshot } from '../../src/core/extension-state';
import { isInteractiveInvocation } from '../../src/core/interactive-invocation';
import { PresenceHeartbeat, presenceBeatForError } from '../../src/core/presence-heartbeat';
import {
  PRESENCE_INTERVAL_MS,
  PRESENCE_MAX_BACKOFF_MS,
} from '../../src/core/presence-heartbeat.constants';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { PresenceLeaseFile } from '../../src/infrastructure/presence-lease-file';
import { PresenceHeartbeatService } from '../../src/services/presence-heartbeat-service';

import type { PresenceBeat } from '../../src/core/presence-heartbeat.types';

const directories: string[] = [];

function directory(): string {
  const created = mkdtempSync(path.join(tmpdir(), 'claw-presence-'));
  directories.push(created);
  return created;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  for (const created of directories.splice(0)) rmSync(created, { force: true, recursive: true });
});

const sent: PresenceBeat = { kind: 'sent' };

describe('PresenceHeartbeat', () => {
  it('beats at once and then every minute', async () => {
    const beat = vi.fn(() => Promise.resolve(sent));
    const heartbeat = new PresenceHeartbeat(beat);

    heartbeat.start();
    heartbeat.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(beat).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL_MS - 1);
    expect(beat).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1 + PRESENCE_INTERVAL_MS);
    expect(beat).toHaveBeenCalledTimes(3);
    heartbeat.stop();
  });

  it('stops for good: no timer is left and the request in flight is aborted', async () => {
    let signal: AbortSignal | undefined;
    const beat = vi.fn((given: AbortSignal) => {
      signal = given;
      return new Promise<PresenceBeat>(() => undefined);
    });
    const heartbeat = new PresenceHeartbeat(beat);
    heartbeat.start();
    await vi.advanceTimersByTimeAsync(0);

    heartbeat.stop();

    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(PRESENCE_MAX_BACKOFF_MS * 3);
    expect(beat).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('backs off while it fails, up to a ceiling, and recovers after a success', async () => {
    const outcomes: PresenceBeat[] = [];
    const at: number[] = [];
    const beat = vi.fn(() => {
      at.push(Date.now());
      return Promise.resolve(outcomes.shift() ?? sent);
    });
    outcomes.push(...Array.from({ length: 6 }, (): PresenceBeat => ({ kind: 'failed' })));
    const heartbeat = new PresenceHeartbeat(beat);

    heartbeat.start();
    await vi.advanceTimersByTimeAsync(PRESENCE_MAX_BACKOFF_MS * 5);
    heartbeat.stop();

    const gaps = at.slice(1).map((time, index) => time - (at[index] ?? 0));
    expect(gaps.slice(0, 6)).toEqual([120_000, 240_000, 480_000, 900_000, 900_000, 900_000]);
    expect(gaps[6]).toBe(PRESENCE_INTERVAL_MS);
  });

  it('waits as long as the server asks, and waits longest on an older server', async () => {
    const at: number[] = [];
    const outcomes: PresenceBeat[] = [
      { kind: 'failed', retryAfterMs: 600_000 },
      { kind: 'unsupported' },
    ];
    const heartbeat = new PresenceHeartbeat(() => {
      at.push(Date.now());
      return Promise.resolve(outcomes.shift() ?? sent);
    });

    heartbeat.start();
    await vi.advanceTimersByTimeAsync(600_000 + PRESENCE_MAX_BACKOFF_MS);
    heartbeat.stop();

    expect((at[1] ?? 0) - (at[0] ?? 0)).toBe(600_000);
    expect((at[2] ?? 0) - (at[1] ?? 0)).toBe(PRESENCE_MAX_BACKOFF_MS);
  });

  it('ends by itself when the session is gone, and treats a thrown beat as a failure', async () => {
    const beat = vi
      .fn<() => Promise<PresenceBeat>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ kind: 'ended' });
    const heartbeat = new PresenceHeartbeat(beat);

    heartbeat.start();
    await vi.advanceTimersByTimeAsync(PRESENCE_MAX_BACKOFF_MS * 4);

    expect(beat).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('presenceBeatForError', () => {
  it.each([
    [{ status: 401 }, 'ended'],
    [{ status: 404 }, 'unsupported'],
    [{ status: 405 }, 'unsupported'],
    [{ status: 429, retryAfterMs: 30_000 }, 'failed'],
    [{ status: 503 }, 'failed'],
    [new Error('offline'), 'failed'],
  ])('reads %o as %s', (error, kind) => {
    expect(presenceBeatForError(error).kind).toBe(kind);
  });

  it('keeps the server’s Retry-After', () => {
    expect(presenceBeatForError({ status: 429, retryAfterMs: 30_000 })).toEqual({
      kind: 'failed',
      retryAfterMs: 30_000,
    });
  });
});

describe('the heartbeat request', () => {
  it('is an empty POST: no workspace, file or prompt can travel', async () => {
    const post = vi.fn(() => Promise.resolve(undefined as never));
    const signal = new AbortController().signal;

    await sendPresence(post, signal);

    expect(post).toHaveBeenCalledWith('/users/me/heartbeat', expect.anything(), {
      method: 'POST',
      body: undefined,
      signal: expect.any(AbortSignal),
    });
  });
});

describe('PresenceLeaseFile', () => {
  function windows(folder: string, clock: { now: number }) {
    const make = (owner: string) =>
      new PresenceLeaseFile(folder, { owner, now: () => clock.now, random: () => 0 });
    return { first: make('window-a'), second: make('window-b') };
  }

  it('lets one window beat for all of them, and the next takes over when it stops', () => {
    const clock = { now: 1_000_000 };
    const { first, second } = windows(directory(), clock);

    expect(first.claim('account')).toEqual({ claimed: true });
    expect(second.claim('account')).toEqual({ claimed: false, retryInMs: 70_000 });

    clock.now += 60_000;
    expect(first.claim('account')).toEqual({ claimed: true });
    expect(second.claim('account').claimed).toBe(false);

    clock.now += 70_001;
    expect(second.claim('account')).toEqual({ claimed: true });
    expect(first.claim('account').claimed).toBe(false);
  });

  it('frees the lease on release, but never another window’s', () => {
    const folder = directory();
    const clock = { now: 5 };
    const { first, second } = windows(folder, clock);
    first.claim('account');

    second.release();
    expect(readdirSync(folder)).toHaveLength(1);
    first.release();
    expect(readdirSync(folder)).toHaveLength(0);
    expect(second.claim('account')).toEqual({ claimed: true });
  });

  it('keeps accounts apart and writes neither the key nor anything about the account', () => {
    const folder = directory();
    const { first, second } = windows(folder, { now: 9 });
    first.claim('https://claw-ai.co|user-secret-id');

    expect(second.claim('https://claw-ai.co|other').claimed).toBe(true);
    const files = readdirSync(folder);
    for (const file of files) {
      expect(file).not.toContain('user-secret-id');
      expect(readFileSync(path.join(folder, file), 'utf8')).not.toContain('user-secret-id');
    }
  });

  it('is not blocked by a damaged lease, a clock from the future or unusable storage', () => {
    const folder = directory();
    const clock = { now: 1_000_000 };
    const { first, second } = windows(folder, clock);
    first.claim('account');
    const [file] = readdirSync(folder);
    writeFileSync(path.join(folder, file ?? ''), 'not json');
    expect(second.claim('account')).toEqual({ claimed: true });
    writeFileSync(path.join(folder, file ?? ''), '{"owner":"x","at":99999999999}');
    expect(second.claim('account')).toEqual({ claimed: true });
    const blocked = path.join(folder, 'a-file');
    writeFileSync(blocked, 'x');
    const unusable = new PresenceLeaseFile(path.join(blocked, 'nested'));
    expect(unusable.claim('account')).toEqual({ claimed: true });
    expect(() => {
      unusable.release();
    }).not.toThrow();
  });
});

describe('PresenceHeartbeatService', () => {
  function setup() {
    const state = new ExtensionState({
      connected: false,
      user: undefined,
      backendUrl: 'https://claw-ai.co',
      runtime: createRuntimeSnapshot(),
    } as unknown as ExtensionSnapshot);
    const send = vi.fn(() => Promise.resolve());
    const lease = {
      claim: vi.fn(() => ({ claimed: true }) as const),
      release: vi.fn(),
    };
    const log = vi.fn();
    const service = new PresenceHeartbeatService(state, { send, lease, log });
    const signIn = (id = 'user-1') => {
      state.update({ connected: true, user: { id } as never });
    };
    const signOut = () => {
      state.update({ connected: false, user: undefined });
    };
    return { state, send, lease, log, service, signIn, signOut };
  }

  it('sends nothing while signed out', async () => {
    const { send, service } = setup();

    await vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL_MS * 3);

    expect(send).not.toHaveBeenCalled();
    service.dispose();
  });

  it('beats at sign-in and every minute, once whatever else changes, and stops at sign-out', async () => {
    const { send, lease, service, state, signIn, signOut } = setup();

    signIn();
    state.update({ busy: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL_MS * 2);
    expect(send).toHaveBeenCalledTimes(3);

    signOut();
    expect(lease.release).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL_MS * 5);
    expect(send).toHaveBeenCalledTimes(3);
    service.dispose();
  });

  it('starts again for another account', async () => {
    const { send, service, signIn } = setup();
    signIn('user-1');
    await vi.advanceTimersByTimeAsync(0);
    signIn('user-2');
    await vi.advanceTimersByTimeAsync(0);

    expect(send).toHaveBeenCalledTimes(2);
    service.dispose();
  });

  it('stops on deactivate and gives up the lease', async () => {
    const { send, lease, service, signIn } = setup();
    signIn();
    await vi.advanceTimersByTimeAsync(0);

    service.dispose();

    expect(lease.release).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL_MS * 5);
    expect(send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not send while another window holds the lease', async () => {
    const { send, lease, service, signIn } = setup();
    lease.claim.mockReturnValue({ claimed: false, retryInMs: 30_000 } as never);

    signIn();
    await vi.advanceTimersByTimeAsync(PRESENCE_INTERVAL_MS * 2);

    expect(send).not.toHaveBeenCalled();
    expect(lease.claim.mock.calls.length).toBeGreaterThan(1);
    service.dispose();
  });

  it('logs a failing streak once, with no error detail, and stops on a lost session', async () => {
    const { send, log, service, signIn } = setup();
    send.mockRejectedValue(Object.assign(new Error('secret response body'), { status: 503 }));

    signIn();
    await vi.advanceTimersByTimeAsync(PRESENCE_MAX_BACKOFF_MS * 2);

    expect(send.mock.calls.length).toBeGreaterThan(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret response body');

    send.mockRejectedValue(Object.assign(new Error('signed out'), { status: 401 }));
    await vi.advanceTimersByTimeAsync(PRESENCE_MAX_BACKOFF_MS);
    const calls = send.mock.calls.length;
    await vi.advanceTimersByTimeAsync(PRESENCE_MAX_BACKOFF_MS * 3);
    expect(send).toHaveBeenCalledTimes(calls);
    service.dispose();
  });
});

describe('isInteractiveInvocation', () => {
  const terminal = { stdinTty: true, stderrTty: true };

  it('is a person at a terminal, even with stdout piped to a file', () => {
    expect(isInteractiveInvocation(terminal, {})).toBe(true);
    expect(isInteractiveInvocation(terminal, { CI: 'false' })).toBe(true);
  });

  it.each([
    [{ stdinTty: false, stderrTty: true }, {}],
    [{ stdinTty: true, stderrTty: false }, {}],
    [terminal, { CI: 'true' }],
    [terminal, { CI: '1' }],
    [terminal, { GITHUB_ACTIONS: 'true' }],
    [terminal, { TF_BUILD: 'True' }],
    [terminal, { JENKINS_URL: 'https://ci.example' }],
    [terminal, { GITLAB_CI: 'true' }],
    [terminal, { BUILDKITE: 'true' }],
    [terminal, { TEAMCITY_VERSION: '2026.1' }],
  ])('is unattended for %o with %o', (streams, environment) => {
    expect(isInteractiveInvocation(streams, environment)).toBe(false);
  });
});
