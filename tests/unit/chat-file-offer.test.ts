import { readFile, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  showInformationMessage: vi.fn(),
  showWarningMessage: vi.fn(),
  showSaveDialog: vi.fn(),
  openExternal: vi.fn(),
  writeFile: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string, value = '') => message.replace('{0}', value) },
  Uri: { file: (path: string) => ({ path }) },
  env: { openExternal: editor.openExternal },
  window: {
    showInformationMessage: editor.showInformationMessage,
    showWarningMessage: editor.showWarningMessage,
    showSaveDialog: editor.showSaveDialog,
  },
  workspace: { workspaceFolders: undefined, fs: { writeFile: editor.writeFile } },
}));

import { offerChatFile } from '../../src/services/chat-file-offer';
import { SAMPLE_FILES } from '../helpers/file-creation-samples';

import type { BackendClient } from '../../src/backend/backend-client';
import type { FileCreationTransport } from '../../src/backend/file-creation-client.types';
import type { z } from 'zod';

const answer = (generationId: string) => ({
  role: 'ASSISTANT',
  content: 'Making your PDF file.',
  metadata: { type: 'file_generation', generationId },
});

function backend(...messages: unknown[]): () => BackendClient {
  return () => ({ listMessages: async () => messages }) as unknown as BackendClient;
}

function transport(format = 'PDF'): FileCreationTransport {
  return {
    post: vi.fn(),
    get: async <T>(_path: string, schema: z.ZodType<T>) =>
      schema.parse({ status: 'COMPLETED', format, assets: [{ id: 'asset-1' }] }),
    download: async () => ({ bytes: SAMPLE_FILES.pdf, contentType: 'application/pdf' }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('a file the chat is making', () => {
  it('is offered when finished, and opened', async () => {
    editor.showInformationMessage.mockResolvedValue('Open');

    await offerChatFile(backend(answer('job-open')), 'thread-1', transport());

    expect(editor.showInformationMessage).toHaveBeenCalledWith(
      'Your PDF file is ready.',
      'Open',
      'Save as…',
    );
    expect(editor.openExternal).toHaveBeenCalledTimes(1);
    const { path } = editor.openExternal.mock.calls[0]?.[0] as { path: string };
    expect(path).toMatch(/clawai-file-job-open\.pdf$/u);
    expect(dirname(path)).toMatch(/clawai-file-[^/\\]+$/u);
    expect(new Uint8Array(await readFile(path))).toEqual(new Uint8Array(SAMPLE_FILES.pdf));
    // Windows has no mode bits; its temp folder is already the user's own.
    if (process.platform !== 'win32') expect((await stat(path)).mode & 0o077).toBe(0);
    await rm(dirname(path), { recursive: true, force: true });
  });

  it('is saved where the user says, without being opened', async () => {
    editor.showInformationMessage.mockResolvedValue('Save as…');
    editor.showSaveDialog.mockResolvedValue({ path: '/chosen.pdf' });

    await offerChatFile(backend(answer('job-save')), 'thread-1', transport());

    expect(editor.writeFile).toHaveBeenCalledWith({ path: '/chosen.pdf' }, SAMPLE_FILES.pdf);
    expect(editor.openExternal).not.toHaveBeenCalled();
  });

  it('is offered once, and only for the newest answer', async () => {
    const newest = backend({ role: 'ASSISTANT', content: 'Hello' }, answer('job-older'));
    await offerChatFile(newest, 'thread-1', transport());
    await offerChatFile(backend(answer('job-once')), 'thread-1', transport());
    await offerChatFile(backend(answer('job-once')), 'thread-1', transport());

    expect(editor.showInformationMessage).toHaveBeenCalledTimes(1);
  });

  it('writes nothing of a kind it does not know, and says so', async () => {
    await offerChatFile(backend(answer('job-bad')), 'thread-1', transport('../EXE'));

    expect(editor.writeFile).not.toHaveBeenCalled();
    expect(editor.showWarningMessage).toHaveBeenCalledTimes(1);
  });
});
