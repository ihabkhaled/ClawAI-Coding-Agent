import { afterEach, describe, expect, it, vi } from 'vitest';

// The request runner builds a RuntimeUiProjector, which imports the editor API.
vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { RUN_STOP_GRACE_MS } from '../../src/core/stop-grace.constants';
import { runStudioRequest } from '../../src/services/studio-request';

import type { ChatAttachment } from '../../src/core/chat-attachment';
import type { AttachmentLease } from '../../src/services/attachment-request-service';
import type { StudioRequest, StudioRequestParts } from '../../src/services/studio-request.types';

const hang = <T = void>(): Promise<T> => new Promise<T>(() => undefined);

function request(signal: AbortSignal): StudioRequest {
  return {
    prompt: 'p',
    attachments: [ATTACHMENT],
    selection: {},
    requestId: 'r1',
    signal,
  };
}

const ATTACHMENT = {
  filename: 'a.png',
  mimeType: 'image/png',
  sizeBytes: 3,
  content: 'aaa',
} as unknown as ChatAttachment;

/** A view that records what the card was told, plus a lease that answers as asked. */
function parts(
  rollback: () => Promise<void>,
  execute: () => Promise<unknown> = async () => {
    throw new Error('boom');
  },
) {
  const posted: Record<string, unknown>[] = [];
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const view = {
    postEvent: (event: Record<string, unknown>) => {
      posted.push(event);
      return Promise.resolve();
    },
    postResult: () => Promise.resolve(),
    postError: () => Promise.resolve(),
  };
  const lease: AttachmentLease = { fileIds: ['f1'], accept: vi.fn(), rollback };
  const subject = {
    view: () => view,
    logger,
    studio: { execute },
    acquireAttachments: async () => lease,
    thread: async () => 'thread-1',
  } as unknown as StudioRequestParts;
  return { posted, subject, logger, lease };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('a stopped request settles its card before it rolls back', () => {
  it('posts STOPPED before any timer runs, then rejects with the run error after the grace', async () => {
    vi.useFakeTimers();
    const { posted, subject } = parts(
      () => hang(),
      () =>
        new Promise<never>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('boom'));
          });
        }),
    );
    const controller = new AbortController();
    const signal = controller.signal;
    let settled = false;
    const done = runStudioRequest(subject, request(controller.signal)).catch((error: unknown) => {
      settled = true;
      return error;
    });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort(new Error('stopped'));
    await vi.advanceTimersByTimeAsync(0);
    expect(posted.map((event) => event.type)).toContain('STOPPED');
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(RUN_STOP_GRACE_MS);
    const error: unknown = await done;
    expect(error).toMatchObject({ message: 'boom' });
  });

  it('throws the run error and logs a failed rollback once', async () => {
    const failure = new Error('rollback broke');
    const { subject, logger } = parts(async () => Promise.reject(failure));
    await expect(runStudioRequest(subject, request(new AbortController().signal))).rejects.toThrow(
      'boom',
    );
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith('Attachment rollback failed', failure);
  });
});
