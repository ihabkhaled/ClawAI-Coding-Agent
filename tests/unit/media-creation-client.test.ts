import { afterEach, describe, expect, it, vi } from 'vitest';

import { mediaCreationClient } from '../../src/backend/media-creation-client';
import { downloadMediaFile } from '../../src/backend/media-creation-download';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { fakeTransport, HTML, mediaModel, MP3, PNG } from '../helpers/media-creation';

import type {
  MediaCreationTransport,
  MediaSendInput,
} from '../../src/backend/media-creation-client.types';
import type { CreatedMedia } from '../../src/core/media-creation.types';

const FAST = { pollMs: 1, totalMs: 5_000 };
const IMAGE = { model: mediaModel('image'), prompt: 'A lighthouse' };

const create = (
  changes: Partial<MediaCreationTransport>,
  signal?: AbortSignal,
): Promise<CreatedMedia> =>
  mediaCreationClient(fakeTransport(changes), FAST).create(IMAGE, { signal });

const sender = () => vi.fn((_input: MediaSendInput) => Promise.resolve());
const done = () => vi.fn((_path: string) => Promise.resolve());

afterEach(() => {
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

describe('creating media', () => {
  it('sends one message with the chosen model, waits, and returns the file', async () => {
    const send = sender();
    const working = ['QUEUED', 'GENERATING'];
    const finished = fakeTransport();
    const row = vi.fn((path: string) => {
      const status = working.shift();
      return status === undefined ? finished.row(path) : Promise.resolve({ status });
    });
    const made = await create({ send, row });

    expect(made.bytes).toEqual(PNG);
    expect(made.row).toMatchObject({ width: 1024, height: 768 });
    expect(row).toHaveBeenCalledTimes(3);
    expect(row).toHaveBeenCalledWith('/images/gen-1');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0].target).toEqual({
      provider: 'GEMINI',
      model: 'gemini-2.5-flash-image',
      name: 'Flash Image',
    });
  });

  it('leaves the chat model to the server for audio', async () => {
    const send = sender();
    const port = mediaCreationClient(
      fakeTransport({
        send,
        messages: () =>
          Promise.resolve([
            {
              role: 'ASSISTANT',
              content: 'Here it is',
              metadata: { mediaGenerations: [{ kind: 'audio', id: 'a1' }] },
            },
          ]),
        download: () => Promise.resolve(MP3),
      }),
      FAST,
    );
    const made = await port.create({ model: mediaModel('audio'), prompt: 'Hello' });
    expect(made.type.mimeType).toBe('audio/mpeg');
    expect(send.mock.calls[0]?.[0]).not.toHaveProperty('target');
  });

  it('shows a safety refusal in the words of the server, and does not try again', async () => {
    const send = sender();
    const row = () =>
      Promise.resolve({
        status: 'FAILED',
        errorCode: 'IMAGE_CONTENT_REJECTED',
        errorMessage: 'This is not allowed.',
      });
    await expect(create({ send, row })).rejects.toMatchObject({
      code: 'REFUSED',
      serverText: 'This is not allowed.',
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('refuses content that is not the kind that was asked for', async () => {
    for (const bytes of [HTML, MP3, new Uint8Array()]) {
      await expect(create({ download: () => Promise.resolve(bytes) })).rejects.toMatchObject({
        code: 'BAD_FILE',
      });
    }
  });

  it('gives up after five failed reads and stops the generation', async () => {
    const row = vi.fn(() => Promise.reject(new Error('offline')));
    const cancel = done();
    await expect(create({ row, cancel })).rejects.toThrow('offline');
    expect(row).toHaveBeenCalledTimes(5);
    expect(cancel).toHaveBeenCalledWith('/images/gen-1/cancel');
  });

  it('sends nothing under zero data retention', async () => {
    zeroRetentionPosture.set({ ...ZERO_RETENTION_OFF, active: true });
    const openThread = vi.fn(() => Promise.resolve('thread-1'));
    await expect(create({ openThread })).rejects.toMatchObject({ code: 'ZERO_RETENTION' });
    expect(openThread).not.toHaveBeenCalled();
  });
});

describe('stopping', () => {
  const working = () => Promise.resolve({ status: 'GENERATING' });

  it('cancels the running generation on the server', async () => {
    const stop = new AbortController();
    const cancel = done();
    const row = () => {
      stop.abort();
      return working();
    };
    await expect(create({ row, cancel }, stop.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
      server: 'stopped',
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('stops the conversation first, and cancels a generation that still appears', async () => {
    const stop = new AbortController();
    const cancel = done();
    const stopThread = done();
    const answered = fakeTransport();
    const messages = (threadId: string) => {
      if (stopThread.mock.calls.length > 0) return answered.messages(threadId);
      stop.abort();
      return Promise.resolve([]);
    };
    await expect(create({ messages, stopThread, cancel }, stop.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    });
    expect(stopThread).toHaveBeenCalledWith('thread-1');
    expect(cancel).toHaveBeenCalledWith('/images/gen-1/cancel');
  });

  it('ends at the time limit and says so when the server could not be told', async () => {
    const port = mediaCreationClient(
      fakeTransport({ row: working, cancel: () => Promise.reject(new Error('offline')) }),
      { pollMs: 1, totalMs: 60 },
    );
    await expect(port.create(IMAGE)).rejects.toMatchObject({
      code: 'TIMED_OUT',
      server: 'unknown',
      message: expect.stringContaining('may still finish') as string,
    });
  });
});

describe('downloading', () => {
  const get = (response: Response) => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(response));
    const { signal } = new AbortController();
    return {
      fetcher,
      result: downloadMediaFile('https://claw.test/f', { a: 'b' }, 100, signal, fetcher),
    };
  };

  it('returns the bytes and never follows a redirect with the sign-in', async () => {
    const { fetcher, result } = get(new Response(Buffer.from(PNG)));
    await expect(result).resolves.toEqual(PNG);
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
  });

  it('stops at the limit, whatever length was declared', async () => {
    await expect(get(new Response('x'.repeat(200))).result).rejects.toMatchObject({
      code: 'BAD_FILE',
    });
    const declared = new Response('x', { headers: { 'content-length': '101' } });
    await expect(get(declared).result).rejects.toMatchObject({ code: 'BAD_FILE' });
  });

  it('reports a refused download', async () => {
    await expect(get(new Response('no', { status: 404 })).result).rejects.toThrow('404');
  });
});
