import { afterEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '../../src/backend/backend-errors';
import { createFileOnServer, fetchCreatedFile } from '../../src/backend/file-creation-client';
import {
  FILE_CREATION_POLL_MAX_MS,
  FILE_CREATION_WAIT_MS,
} from '../../src/backend/file-creation-client.constants';
import { downloadCreatedFile } from '../../src/backend/file-creation-download';
import { ZeroRetentionRefusedError } from '../../src/backend/zero-retention-guard';
import { FileCreationError } from '../../src/core/file-creation';
import { FILE_CREATION_MAX_FILE_BYTES } from '../../src/core/file-creation.constants';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { httpFileCreation } from '../../src/sdk/file-creation-http';
import { SAMPLE_FILES } from '../helpers/file-creation-samples';

import type { FileCreationTransport } from '../../src/backend/file-creation-client.types';
import type { z } from 'zod';

const request = { content: '# Hi', format: 'pdf', title: 'Hi' } as const;
const finished = { status: 'COMPLETED', assets: [{ id: 'asset-1', sizeBytes: 9 }] };

afterEach(() => {
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

function clock() {
  const waits: number[] = [];
  let time = 0;
  return {
    waits,
    now: () => time,
    sleep: async (ms: number) => {
      waits.push(ms);
      time += ms;
    },
  };
}

interface Answers {
  readonly started?: unknown;
  readonly jobs?: readonly unknown[];
  readonly file?: { bytes: Uint8Array; contentType: string | null };
}

function transport({ started = { generationId: 'job-1' }, jobs = [finished], file }: Answers = {}) {
  let read = 0;
  const parts = {
    post: vi.fn(async (_path: string, _options: unknown) => started),
    get: vi.fn(async (_path: string): Promise<unknown> => {
      const next = jobs[Math.min(read, jobs.length - 1)];
      read += 1;
      if (next instanceof Error) throw next;
      return next;
    }),
    download: vi.fn(
      async () => file ?? { bytes: SAMPLE_FILES.pdf, contentType: 'application/pdf' },
    ),
  };
  const bound: FileCreationTransport = {
    post: async <T>(path: string, schema: z.ZodType<T>, options: unknown) =>
      schema.parse(await parts.post(path, options)),
    get: async <T>(path: string, schema: z.ZodType<T>) => schema.parse(await parts.get(path)),
    download: parts.download,
  };
  return { parts, bound };
}

async function problemOf(run: Promise<unknown>): Promise<unknown> {
  const error: unknown = await run.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  return error instanceof FileCreationError ? error.problem : error;
}

describe('createFileOnServer', () => {
  it('starts once, waits with growing pauses and returns the checked bytes', async () => {
    const { parts, bound } = transport({
      jobs: [{ status: 'QUEUED' }, { status: 'CONVERTING', assets: [] }, finished],
    });
    const time = clock();

    const bytes = await createFileOnServer(bound, request, undefined, time);

    expect(Buffer.from(bytes).toString()).toBe('%PDF-1.7\n');
    expect(parts.post).toHaveBeenCalledOnce();
    expect(parts.post).toHaveBeenCalledWith('/file-generations/export', {
      method: 'POST',
      body: { content: '# Hi', format: 'PDF', title: 'Hi' },
    });
    expect(parts.get).toHaveBeenCalledWith('/file-generations/job-1');
    expect(parts.download).toHaveBeenCalledWith(
      '/file-generations/job-1/assets/asset-1/download',
      FILE_CREATION_MAX_FILE_BYTES,
      undefined,
    );
    expect(time.waits).toEqual([1_000, 1_500, 2_250]);
  });

  it.each([
    [404, 'old-server'],
    [405, 'old-server'],
    [501, 'old-server'],
    [429, 'busy'],
    [400, 'refused'],
  ])('names the reason for a %i on the start', async (status, expected) => {
    const { parts, bound } = transport();
    parts.post.mockRejectedValue(new BackendRequestError('no', status, false));
    expect(await problemOf(createFileOnServer(bound, request))).toBe(expected);
    expect(parts.post).toHaveBeenCalledOnce();
  });

  it('passes a plan limit and a sign-in refusal on untouched', async () => {
    const { parts, bound } = transport();
    const limit = new BackendRequestError('limit', 429, false, {
      refusalCode: 'QUOTA_DAILY_EXCEEDED',
    });
    const signIn = new BackendRequestError('Connect', 401, false);
    parts.post.mockRejectedValueOnce(signIn).mockRejectedValueOnce(limit);
    expect(await problemOf(createFileOnServer(bound, request))).toBe(signIn);
    expect(await problemOf(createFileOnServer(bound, request))).toBe(limit);
  });

  it('stops waiting at the deadline', async () => {
    const { bound } = transport({ jobs: [{ status: 'QUEUED' }] });
    const time = clock();
    expect(await problemOf(createFileOnServer(bound, request, undefined, time))).toBe('timed-out');
    expect(time.now()).toBeLessThan(FILE_CREATION_WAIT_MS + FILE_CREATION_POLL_MAX_MS);
  });

  it.each(['FAILED', 'TIMED_OUT', 'CANCELLED'])(
    'reports a job that ended as %s',
    async (status) => {
      const { bound } = transport({ jobs: [{ status }] });
      expect(await problemOf(createFileOnServer(bound, request, undefined, clock()))).toBe(
        'failed',
      );
    },
  );

  it('forgives a short outage, not a long one and not a real answer', async () => {
    const down = new BackendRequestError('down', 503, true);
    const gone = new BackendRequestError('gone', 404, false);
    const wait = (jobs: readonly unknown[]) =>
      problemOf(createFileOnServer(transport({ jobs }).bound, request, undefined, clock()));
    expect(await wait([down, down, finished])).toBeUndefined();
    expect(await wait([down])).toBe(down);
    expect(await wait([gone])).toBe(gone);
  });

  it('stops on cancel, before the start and during the wait', async () => {
    const early = transport();
    await expect(createFileOnServer(early.bound, request, AbortSignal.abort())).rejects.toThrow();
    expect(early.parts.post).not.toHaveBeenCalled();

    const abort = new AbortController();
    const { parts, bound } = transport({ jobs: [{ status: 'QUEUED' }] });
    const time = clock();
    const sleep = async (ms: number) => {
      await time.sleep(ms);
      if (time.waits.length === 2) abort.abort();
    };
    await expect(
      createFileOnServer(bound, request, abort.signal, { now: time.now, sleep }),
    ).rejects.toThrow();
    expect(parts.get).toHaveBeenCalledOnce();
    expect(parts.download).not.toHaveBeenCalled();
  });

  it('refuses an id that would change the address', async () => {
    const start = transport({ started: { generationId: '../users/me' } });
    await expect(createFileOnServer(start.bound, request)).rejects.toThrow();
    expect(start.parts.get).not.toHaveBeenCalled();

    const asset = transport({
      jobs: [{ status: 'COMPLETED', assets: [{ id: 'a/../../x', sizeBytes: 1 }] }],
    });
    await expect(createFileOnServer(asset.bound, request, undefined, clock())).rejects.toThrow();
    expect(asset.parts.download).not.toHaveBeenCalled();
  });

  it('refuses a file that is too large, cut short, or not what it says', async () => {
    const run = (answers: Answers) =>
      problemOf(createFileOnServer(transport(answers).bound, request, undefined, clock()));
    const sized = (sizeBytes: number | null) => [
      { status: 'COMPLETED', assets: [{ id: 'a', sizeBytes }] },
    ];
    expect(await run({ jobs: sized(FILE_CREATION_MAX_FILE_BYTES + 1) })).toBe('file-too-large');
    expect(await run({ jobs: sized(500) })).toBe('bad-file');
    const page = { bytes: Buffer.from('<html>'), contentType: 'text/html' };
    expect(await run({ jobs: sized(null), file: page })).toBe('bad-file');
  });

  it('says when the finished file had expired', async () => {
    const { parts, bound } = transport();
    parts.download.mockRejectedValue(new BackendRequestError('expired', 410, false));
    expect(await problemOf(createFileOnServer(bound, request, undefined, clock()))).toBe('expired');
  });
});

describe('downloadCreatedFile', () => {
  const input = {
    url: 'https://claw.example/api/v1/file-generations/j/assets/a/download',
    path: '/file-generations/j/assets/a/download',
    token: 'signed-in',
    limitBytes: 10,
  };

  it('sends the token to that address and refuses a redirect', async () => {
    const fetcher = vi.fn(
      async (_url: unknown, _init?: RequestInit) =>
        new Response('12345', { headers: { 'content-type': 'text/plain' } }),
    );
    const file = await downloadCreatedFile({ ...input, fetcher });
    expect(Buffer.from(file.bytes).toString()).toBe('12345');
    expect(file.contentType).toBe('text/plain');
    expect(fetcher.mock.calls[0]?.[0]).toBe(input.url);
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      redirect: 'error',
      headers: { Authorization: 'Bearer signed-in' },
    });
  });

  it('stops at the limit, declared or not', async () => {
    const declared = vi.fn(async () => new Response('x', { headers: { 'content-length': '11' } }));
    const streamed = vi.fn(async () => new Response('x'.repeat(11)));
    expect(await problemOf(downloadCreatedFile({ ...input, fetcher: declared }))).toBe(
      'file-too-large',
    );
    expect(await problemOf(downloadCreatedFile({ ...input, fetcher: streamed }))).toBe(
      'file-too-large',
    );
  });

  it('sends nothing when signed out, and keeps the status of a refusal', async () => {
    const fetcher = vi.fn(async () => new Response('{}', { status: 410 }));
    await expect(
      downloadCreatedFile({ ...input, token: undefined, fetcher }),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetcher).not.toHaveBeenCalled();
    await expect(downloadCreatedFile({ ...input, fetcher })).rejects.toMatchObject({ status: 410 });
  });
});

describe('a file the server made for a chat answer', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  const job = (format: string) => [{ ...finished, format }];

  it('brings back a picture of a chart, which the file tool itself cannot ask for', async () => {
    const answers = { jobs: job('PNG'), file: { bytes: PNG, contentType: 'image/png' } };
    expect(await fetchCreatedFile(transport(answers).bound, 'job-1', undefined, clock())).toEqual({
      format: 'png',
      bytes: PNG,
    });
  });

  it.each([
    ['an error page called a picture', 'PNG', 'image/png', 'Not found'],
    ['a picture with another type', 'PNG', 'text/html', PNG],
    ['a kind this version does not know', 'EXE', 'application/octet-stream', PNG],
  ])('refuses %s', async (_name, format, contentType, body) => {
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    const sized = [{ status: 'COMPLETED', format, assets: [{ id: 'asset-1' }] }];
    const parts = transport({ jobs: sized, file: { bytes, contentType } });
    expect(await problemOf(fetchCreatedFile(parts.bound, 'job-1', undefined, clock()))).toBe(
      'bad-file',
    );
  });
});

describe('zero data retention', () => {
  it('refuses the start before anything is sent', async () => {
    zeroRetentionPosture.set({ active: true, source: 'setting' });
    const fetcher = vi.fn();
    const port = httpFileCreation('https://claw.example/api/v1', () => 'signed-in', fetcher);
    await expect(port.create(request)).rejects.toBeInstanceOf(ZeroRetentionRefusedError);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
