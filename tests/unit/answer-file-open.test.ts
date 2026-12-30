import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  opened: [] as unknown[],
  warned: [] as string[],
  saveAs: vi.fn(),
  row: vi.fn(),
  download: vi.fn(),
  created: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  env: { openExternal: (uri: unknown) => Promise.resolve(fake.opened.push(uri)) },
  window: { showWarningMessage: (text: string) => Promise.resolve(fake.warned.push(text)) },
}));
vi.mock('../../src/backend/file-creation-client', () => ({ fetchCreatedFile: fake.created }));
vi.mock('../../src/services/backend-file-creation', () => ({ backendFileTransport: () => ({}) }));
vi.mock('../../src/services/backend-media-creation', () => ({
  mediaTransportFor: () => ({ row: fake.row, download: fake.download }),
}));
vi.mock('../../src/services/chat-file-offer', () => ({
  privateCopy: (name: string) => Promise.resolve(name),
  saveAs: fake.saveAs,
}));

import { openAnswerFile } from '../../src/services/answer-file-open';

import type { BackendClient } from '../../src/backend/backend-client';

const client = {} as unknown as BackendClient;
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

describe('openAnswerFile', () => {
  beforeEach(() => {
    fake.opened.length = 0;
    fake.warned.length = 0;
    fake.saveAs.mockReset();
    fake.row.mockReset();
    fake.download.mockReset();
    fake.created.mockReset();
  });

  it('opens a made file from a private copy', async () => {
    fake.created.mockResolvedValue({ format: 'pdf', bytes: png });

    await openAnswerFile(client, 'open', { kind: 'file', id: 'job' });

    expect(fake.opened).toEqual(['clawai-file-job.pdf']);
  });

  it('saves a picture under the name its own bytes call for', async () => {
    fake.row.mockResolvedValue({
      status: 'COMPLETED',
      asset: { downloadUrl: '/api/v1/files/download/f1' },
    });
    fake.download.mockResolvedValue(png);

    await openAnswerFile(client, 'save', { kind: 'image', id: 'img' });

    expect(fake.row).toHaveBeenCalledWith('/images/img');
    expect(fake.saveAs).toHaveBeenCalledWith('clawai-image-img.png', 'png', png);
  });

  it.each([
    ['there is no file yet', { status: 'GENERATING' }, png],
    [
      'the bytes are not the kind asked for',
      { status: 'COMPLETED', asset: { downloadUrl: '/api/v1/files/download/f1' } },
      new Uint8Array([1, 2, 3]),
    ],
  ])('warns and writes nothing when %s', async (_, row, bytes) => {
    fake.row.mockResolvedValue(row);
    fake.download.mockResolvedValue(bytes);

    await openAnswerFile(client, 'open', { kind: 'image', id: 'img' });

    expect(fake.opened).toEqual([]);
    expect(fake.saveAs).not.toHaveBeenCalled();
    expect(fake.warned).toHaveLength(1);
  });
});
