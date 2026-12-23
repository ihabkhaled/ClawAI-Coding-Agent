import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '../../src/backend/backend-errors';
import { localRunEndings } from '../../src/core/diagnostic-report-local-endings';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { createInstallationKey } from '../../src/infrastructure/installation-key';
import { DiagnosticReportService } from '../../src/services/diagnostic-report-service';
import { DIAGNOSTIC_FLUSH_INTERVAL_MS } from '../../src/services/diagnostic-report-service.constants';

import type { DiagnosticEvent } from '../../src/core/diagnostic-report-event.types';
import type { InstallationKey } from '../../src/infrastructure/installation-key.types';
import type { DiagnosticReportDependencies } from '../../src/services/diagnostic-report-service.types';

const KEY_ID = 'k'.repeat(24);
const SCOPE = 'scope-a';

function setup() {
  const posture = { consented: true, allowed: true, scope: SCOPE as string | undefined };
  const waiting: DiagnosticEvent[] = [];
  const stored = new Map<string, InstallationKey>();
  const clock = { now: Date.parse('2026-12-23T10:00:00.000Z') };
  let next = 0;
  const queue = {
    add: vi.fn(async (_scope: string, event: DiagnosticEvent) => {
      waiting.push(event);
      return true;
    }),
    peek: vi.fn(async (_scope: string, limit: number) => waiting.slice(0, limit)),
    remove: vi.fn(async (_scope: string, events: readonly DiagnosticEvent[]) => {
      for (const event of events) {
        const index = waiting.findIndex(({ event_id: id }) => id === event.event_id);
        if (index >= 0) waiting.splice(index, 1);
      }
    }),
    clear: vi.fn(async () => {
      waiting.length = 0;
    }),
  };
  const keys = {
    load: vi.fn(async (scope: string) => stored.get(scope)),
    loadOrCreate: vi.fn(async (scope: string) => {
      const key = stored.get(scope) ?? createInstallationKey();
      stored.set(scope, key);
      return key;
    }),
    save: vi.fn(async (scope: string, key: InstallationKey) => {
      stored.set(scope, key);
    }),
    forget: vi.fn(async (scope: string) => {
      stored.delete(scope);
    }),
  };
  const incidents = {
    register: vi.fn(async () => KEY_ID),
    send: vi.fn(
      async (_signer: unknown, _keyId: string, _body: string, _signal: AbortSignal) => undefined,
    ),
    revoke: vi.fn(async () => undefined),
    mine: vi.fn(async () => ({ items: [], more: false })),
    deleteMine: vi.fn(async () => 0),
  };
  const unsubscribe = vi.fn();
  const subscribe = vi.fn((_listener: unknown) => unsubscribe);
  const logger = { info: vi.fn() };
  const dependencies: DiagnosticReportDependencies = {
    state: { snapshot: { runtime: createRuntimeSnapshot() }, subscribe } as never,
    definitions: () => [],
    queue,
    keys,
    incidents,
    consented: () => posture.consented,
    allowed: () => posture.allowed,
    scope: () => posture.scope,
    logger,
    extensionVersion: '1.2.3',
    platform: 'linux',
    now: () => clock.now,
    eventId: () => {
      next += 1;
      return `11111111-1111-4111-8111-${String(next).padStart(12, '0')}`;
    },
  };
  const service = new DiagnosticReportService(dependencies);
  return {
    clock,
    incidents,
    keys,
    logger,
    posture,
    queue,
    service,
    stored,
    subscribe,
    unsubscribe,
    waiting,
  };
}

let ending = 0;
function failRun(status = 500): void {
  ending += 1;
  localRunEndings.publish({
    kind: 'thrown',
    runId: `run-${String(ending)}`,
    error: Object.assign(new Error('C:/private/plan.md'), { status }),
  });
}

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

let current: ReturnType<typeof setup>;

beforeEach(() => {
  vi.useFakeTimers();
  current = setup();
});

afterEach(() => {
  current.service.dispose();
  vi.useRealTimers();
});

describe('DiagnosticReportService', () => {
  it('does nothing at all without consent', async () => {
    current.posture.consented = false;
    current.service.refresh();
    failRun();
    await vi.advanceTimersByTimeAsync(DIAGNOSTIC_FLUSH_INTERVAL_MS * 2);

    expect(current.subscribe).not.toHaveBeenCalled();
    expect(current.queue.add).not.toHaveBeenCalled();
    expect(current.keys.loadOrCreate).not.toHaveBeenCalled();
    expect(current.incidents.send).not.toHaveBeenCalled();
  });

  it('queues a failure, registers once, sends later and removes what was sent', async () => {
    current.service.refresh();
    failRun();
    await settle();
    expect(current.waiting).toHaveLength(1);
    expect(current.incidents.send).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(DIAGNOSTIC_FLUSH_INTERVAL_MS);
    expect(current.incidents.register).toHaveBeenCalledTimes(1);
    expect(current.waiting).toHaveLength(0);
    const [, keyId, body] = current.incidents.send.mock.calls[0] ?? [];
    expect(keyId).toBe(KEY_ID);
    expect(body).toContain('HTTP_500');
    expect(body).not.toContain('private');

    failRun();
    await vi.advanceTimersByTimeAsync(DIAGNOSTIC_FLUSH_INTERVAL_MS);
    expect(current.incidents.register).toHaveBeenCalledTimes(1);
    expect(current.incidents.send).toHaveBeenCalledTimes(2);
  });

  it('previews the exact body that is sent next', async () => {
    current.service.refresh();
    expect((await current.service.preview()).example).toBe(true);
    failRun();
    await settle();

    const preview = await current.service.preview();
    await current.service.flush();

    expect(preview.example).toBe(false);
    expect(current.incidents.send.mock.calls[0]?.[2]).toBe(JSON.stringify(preview.batch));
  });

  it('is silent for the rest of the window after a missing server, with one log line', async () => {
    current.incidents.send.mockRejectedValue(new BackendRequestError('no such route', 404, false));
    current.service.refresh();
    failRun();
    await vi.advanceTimersByTimeAsync(DIAGNOSTIC_FLUSH_INTERVAL_MS * 30);

    expect(current.incidents.send).toHaveBeenCalledTimes(1);
    expect(current.logger.info).toHaveBeenCalledTimes(1);
    expect(current.waiting).toHaveLength(1);
  });

  it('waits longer after each outage and keeps the reports', async () => {
    current.incidents.send.mockRejectedValue(new BackendRequestError('down', 503, true));
    current.service.refresh();
    failRun();
    await settle();

    await current.service.flush();
    await current.service.flush();
    expect(current.incidents.send).toHaveBeenCalledTimes(1);

    current.clock.now += DIAGNOSTIC_FLUSH_INTERVAL_MS * 2;
    await current.service.flush();
    expect(current.incidents.send).toHaveBeenCalledTimes(2);

    current.clock.now += DIAGNOSTIC_FLUSH_INTERVAL_MS * 2;
    await current.service.flush();
    expect(current.incidents.send).toHaveBeenCalledTimes(2);
    expect(current.logger.info).toHaveBeenCalledTimes(1);
    expect(current.waiting).toHaveLength(1);
  });

  it('drops a batch the server calls invalid', async () => {
    current.incidents.send.mockRejectedValue(new BackendRequestError('invalid', 400, false));
    current.service.refresh();
    failRun();
    await settle();
    await current.service.flush();

    expect(current.waiting).toHaveLength(0);
  });

  it('forgets a key the server refuses', async () => {
    current.incidents.send.mockRejectedValue(new BackendRequestError('no', 401, false));
    current.service.refresh();
    failRun();
    await settle();
    await current.service.flush();

    expect(current.stored.size).toBe(0);
    expect(current.incidents.revoke).toHaveBeenCalledWith(KEY_ID, expect.anything());
  });

  it('stops watching and sending the moment it is no longer allowed', async () => {
    current.service.refresh();
    failRun();
    await settle();
    current.posture.allowed = false;
    failRun();
    await settle();
    await current.service.flush();
    current.service.refresh();

    expect(current.queue.add).toHaveBeenCalledTimes(1);
    expect(current.incidents.send).not.toHaveBeenCalled();
    expect(current.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('ends a send in progress when the user turns reports off, and says nothing', async () => {
    current.incidents.send.mockImplementation(
      (_signer, _keyId, _body, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('stopped'));
          });
        }),
    );
    current.service.refresh();
    failRun();
    await settle();
    const flushing = current.service.flush();
    await settle();
    current.posture.consented = false;
    await current.service.withdraw();
    await flushing;

    expect(current.waiting).toHaveLength(0);
    expect(current.stored.size).toBe(0);
    expect(current.logger.info).not.toHaveBeenCalled();
  });

  it('does not bring a key back when reports are turned off during registration', async () => {
    current.incidents.register.mockImplementation(async () => {
      current.posture.consented = false;
      await current.service.withdraw();
      return KEY_ID;
    });
    current.service.refresh();
    failRun();
    await settle();
    await current.service.flush();

    expect(current.keys.save).not.toHaveBeenCalled();
    expect(current.incidents.revoke).toHaveBeenCalledWith(KEY_ID, expect.anything());
    expect(current.incidents.send).not.toHaveBeenCalled();
    expect(current.stored.size).toBe(0);
  });

  it('survives a queue that cannot be written', async () => {
    current.queue.add.mockRejectedValue(new Error('disk full'));
    current.service.refresh();

    expect(() => {
      failRun();
    }).not.toThrow();
    await settle();
    await expect(current.service.flush()).resolves.toBeUndefined();
  });

  it('records nothing while signed out', async () => {
    current.posture.scope = undefined;
    current.service.refresh();
    failRun();
    await vi.advanceTimersByTimeAsync(DIAGNOSTIC_FLUSH_INTERVAL_MS);

    expect(current.queue.add).not.toHaveBeenCalled();
    expect(current.incidents.send).not.toHaveBeenCalled();
  });
});
