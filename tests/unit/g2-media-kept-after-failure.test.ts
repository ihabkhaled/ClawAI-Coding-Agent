import { describe, expect, it, vi } from 'vitest';

import { mediaCreationClient } from '../../src/backend/media-creation-client';
import { MEDIA_DOWNLOAD_ATTEMPTS } from '../../src/backend/media-creation-client.constants';
import { MediaKeptError } from '../../src/backend/media-creation-error';
import { readMediaRow } from '../../src/core/media-creation-reply';
import { MEDIA_FILE_TYPES } from '../../src/core/media-creation.constants';
import { createWorkspaceMedia, saveMadeMedia } from '../../src/infrastructure/media-creation-flow';
import { MediaCreationToolExecutor } from '../../src/infrastructure/media-creation-tool-executor';
import { fakeTransport, JPEG, MEDIA_MODELS, mediaModel } from '../helpers/media-creation';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type {
  MediaWorkspace,
  MediaWrite,
} from '../../src/infrastructure/media-creation-flow.types';

const FAST = { pollMs: 1, totalMs: 5_000 };
const IMAGE = { model: mediaModel('image'), prompt: 'A lighthouse' };
const MADE = {
  bytes: JPEG,
  type: MEDIA_FILE_TYPES.jpeg,
  row: readMediaRow({
    status: 'COMPLETED',
    model: 'gemini-2.5-flash-image',
    assets: [{ downloadUrl: '/api/v1/files/download/file-9' }],
  }),
};

describe('a made file whose download drops is tried again, then reported as kept', () => {
  it('succeeds when a later try gets the bytes, without making the file again', async () => {
    const send = vi.fn(() => Promise.resolve());
    const download = vi
      .fn<() => Promise<Uint8Array>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(JPEG);
    const made = await mediaCreationClient(fakeTransport({ send, download }), FAST).create(IMAGE);

    expect(made.bytes).toEqual(JPEG);
    expect(download).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('says it exists in the account and gives the file id when every try fails', async () => {
    const download = vi.fn(() => Promise.reject(new Error('network')));
    const error = await mediaCreationClient(fakeTransport({ download }), FAST)
      .create(IMAGE)
      .catch((caught: unknown) => caught);

    expect(download).toHaveBeenCalledTimes(MEDIA_DOWNLOAD_ATTEMPTS);
    expect(error).toBeInstanceOf(MediaKeptError);
    expect(error).toMatchObject({ code: 'SAVE_FAILED', fileId: 'file-1' });
    expect((error as Error).message).toContain('Do not create it again');
  });

  it('does not keep trying after the caller stops it', async () => {
    const stop = new AbortController();
    const download = vi.fn(() => {
      stop.abort();
      return Promise.reject(new Error('network'));
    });

    await expect(
      mediaCreationClient(fakeTransport({ download }), FAST).create(IMAGE, { signal: stop.signal }),
    ).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(download).toHaveBeenCalledTimes(1);
  });
});

describe('a made file whose save fails is kept for a second save', () => {
  function ports(write: MediaWorkspace['write']) {
    const create = vi.fn(() => Promise.resolve(MADE));
    return {
      create,
      ports: {
        media: { models: () => Promise.resolve(MEDIA_MODELS), create },
        workspace: { isTrusted: () => true, exists: () => Promise.resolve(false), write },
      },
    };
  }
  const request = { ...IMAGE, rootKey: 'root', path: 'art/a.png' };

  it('throws a kept error with the bytes, and "save again" never asks the server again', async () => {
    const write = vi
      .fn<(input: MediaWrite) => Promise<void>>()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValue(undefined);
    const seat = ports(write);

    const error = await createWorkspaceMedia(seat.ports, request).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(MediaKeptError);
    const kept = error as MediaKeptError;
    expect(kept.fileId).toBe('file-9');
    expect(kept.made?.bytes).toEqual(JPEG);
    expect(kept.message).toContain('disk full');

    const saved = await saveMadeMedia(seat.ports, kept.target ?? request, kept.made ?? MADE);
    expect(saved.path).toMatch(/^art\/a\.jpe?g$/);
    expect(seat.create).toHaveBeenCalledTimes(1);
  });

  it('keeps the file when trust is taken away while it is being made', async () => {
    let trusted = true;
    const seat = ports(() => Promise.resolve());
    seat.ports.workspace.isTrusted = () => trusted;
    seat.create.mockImplementation(() => {
      trusted = false;
      return Promise.resolve(MADE);
    });

    await expect(createWorkspaceMedia(seat.ports, request)).rejects.toBeInstanceOf(MediaKeptError);
  });
});

describe('the agent tool is told not to create it again', () => {
  it('returns created false, the file id and doNotCreateAgain', async () => {
    const executor = new MediaCreationToolExecutor(
      {
        media: { models: () => Promise.resolve(MEDIA_MODELS), create: () => Promise.resolve(MADE) },
        workspace: {
          isTrusted: () => true,
          exists: () => Promise.resolve(false),
          write: () => Promise.reject(new Error('read-only')),
        },
      },
      () => true,
    );
    const invocation = {
      schemaVersion: '2.0',
      invocationId: 'invocation:media',
      runId: 'runtime:media',
      turnId: 'turn:media',
      toolName: 'workspace.create-media',
      toolVersion: '1.0.0',
      operation: 'image',
      arguments: { model: mediaModel('image').id, prompt: 'A lighthouse', path: 'art/a.png' },
      targetId: 'target:workspace',
      epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
      idempotencyKey: 'idempotency:media',
      requestedAt: '2026-12-23T00:00:00.000Z',
    } as unknown as ToolInvocation;

    const result = await executor.execute(invocation);

    expect(result.structured).toMatchObject({
      created: false,
      reason: 'SAVE_FAILED',
      fileId: 'file-9',
      doNotCreateAgain: true,
    });
  });
});
