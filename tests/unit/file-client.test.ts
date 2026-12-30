import { describe, expect, it, vi } from 'vitest';

import { uploadFile } from '../../src/backend/file-client';
import {
  CHUNKED_UPLOAD_ATTEMPTS,
  CHUNKED_UPLOAD_THRESHOLD_BYTES,
} from '../../src/backend/file-client.constants';
import { zeroRetentionBlockedFeature } from '../../src/core/zero-retention';

import type { FileRequester } from '../../src/backend/file-client.types';
import type { ChatAttachment } from '../../src/core/chat-attachment';

interface Call {
  path: string;
  method: string;
  body?: unknown;
}

function attachment(bytes: number): ChatAttachment {
  const content = Buffer.alloc(bytes, 7).toString('base64');
  return { clientId: 'a', content, filename: 'clip.mp4', mimeType: 'video/mp4', sizeBytes: bytes };
}

function backend(fail: (call: Call) => Error | undefined = () => undefined) {
  const calls: Call[] = [];
  const request = (async (path: string, _schema: unknown, options: Omit<Call, 'path'>) => {
    const call = { path, method: options.method, body: options.body };
    calls.push(call);
    const error = fail(call);
    if (error !== undefined) throw error;
    return path.endsWith('/init') ? { uploadId: 'u/1' } : { id: 'file-1' };
  }) as unknown as FileRequester;
  return { calls, request };
}

const pause = vi.fn(async () => undefined);
const big = CHUNKED_UPLOAD_THRESHOLD_BYTES + 5;
const status = (code: number): Error => Object.assign(new Error('no'), { status: code });

describe('uploadFile', () => {
  it('sends a small file in one request', async () => {
    const { calls, request } = backend();
    await uploadFile(request, attachment(10));
    expect(calls.map((call) => call.path)).toEqual(['/files/upload']);
  });

  it('sends a large file in pieces that rebuild the same bytes, then completes', async () => {
    const { calls, request } = backend();
    const file = attachment(big);
    await expect(uploadFile(request, file)).resolves.toEqual({ id: 'file-1' });
    expect(calls.map((call) => call.path)).toEqual([
      '/files/upload/chunked/init',
      '/files/upload/chunked/u%2F1/chunks/0',
      '/files/upload/chunked/u%2F1/chunks/1',
      '/files/upload/chunked/u%2F1/complete',
    ]);
    const rebuilt = Buffer.concat(
      calls
        .slice(1, 3)
        .map((call) => Buffer.from((call.body as { content: string }).content, 'base64')),
    );
    expect(rebuilt.equals(Buffer.from(file.content, 'base64'))).toBe(true);
    expect(calls[0]?.body).toMatchObject({ sizeBytes: big, totalChunks: 2 });
  });

  it('retries a piece that failed for a passing reason', async () => {
    let failures = 1;
    const { calls, request } = backend((call) =>
      call.path.endsWith('/chunks/0') && failures-- > 0 ? status(503) : undefined,
    );
    await uploadFile(request, attachment(big), undefined, pause);
    expect(calls.filter((call) => call.path.endsWith('/chunks/0'))).toHaveLength(2);
    expect(pause).toHaveBeenCalled();
  });

  it.each([
    ['a final refusal', 413, 1],
    ['a server that stays down', 503, CHUNKED_UPLOAD_ATTEMPTS],
  ])('gives the session back after %s', async (_name, code, attempts) => {
    const { calls, request } = backend((call) =>
      call.path.endsWith('/chunks/0') ? status(code) : undefined,
    );
    await expect(uploadFile(request, attachment(big), undefined, pause)).rejects.toThrow('no');
    expect(calls.filter((call) => call.path.endsWith('/chunks/0'))).toHaveLength(attempts);
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/files/upload/chunked/u%2F1' });
  });

  it('does not use a file the scan refused at completion', async () => {
    const { calls, request } = backend((call) =>
      call.path.endsWith('/complete') ? status(422) : undefined,
    );
    await expect(uploadFile(request, attachment(big))).rejects.toThrow('no');
    expect(calls.at(-1)?.method).toBe('DELETE');
  });

  it('stops and gives the session back when the user cancels', async () => {
    const controller = new AbortController();
    const { calls, request } = backend((call) => {
      if (call.path.endsWith('/chunks/0')) controller.abort();
      return undefined;
    });
    await expect(uploadFile(request, attachment(big), controller.signal)).rejects.toThrow();
    expect(calls.some((call) => call.path.endsWith('/chunks/1'))).toBe(false);
    expect(calls.at(-1)?.method).toBe('DELETE');
  });

  it('keeps every piece of an upload blocked under zero data retention', () => {
    for (const path of ['/files/upload/chunked/init', '/files/upload/chunked/u/chunks/0']) {
      expect(zeroRetentionBlockedFeature('POST', path)).toBe('upload');
    }
  });
});
