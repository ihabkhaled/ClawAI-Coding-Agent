import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseXml } from '../../scripts/labs/diagram-file-checks.mjs';
import { FILE_CREATION_FORMATS } from '../../src/core/file-creation.constants';
import { httpFileCreation } from '../../src/sdk/file-creation-http';
import { fileCreationToolkit } from '../../src/sdk/file-creation-toolkit';
import { httpMediaCreation } from '../../src/sdk/media-creation-http';
import { mediaCreationToolkit } from '../../src/sdk/media-creation-toolkit';
import { startFakeClawAi } from '../helpers/fake-clawai-server';
import {
  mp4Boxes,
  pdfProblem,
  pngProblem,
  tinyDocx,
  tinyHtml,
  tinyMp4,
  tinyPdf,
  tinyPng,
  tinyPptx,
  tinyWav,
  tinyXlsx,
  wavProblem,
  zipParts,
} from '../helpers/tiny-real-files';

import type { AgentPermissions } from '../../src/sdk/workspace-toolkit.types';
import type { FakeServer } from '../helpers/fake-clawai-server';

const TOKEN = 'local-test-bearer';
const GRANT: AgentPermissions = {
  allow: ['read', 'write', 'http', 'http-write'],
  approve: () => true,
};
let server: FakeServer;
let workspace = '';

beforeAll(async () => {
  server = await startFakeClawAi();
  workspace = mkdtempSync(path.join(tmpdir(), 'claw-fake-files-'));
  for (const format of ['pdf', 'docx', 'xlsx', 'pptx', 'html'] as const) {
    const bytes = {
      pdf: tinyPdf(),
      docx: await tinyDocx(),
      xlsx: await tinyXlsx(),
      pptx: await tinyPptx(),
      html: tinyHtml(),
    }[format];
    server.setFile(format, { bytes, contentType: FILE_CREATION_FORMATS[format].mimeType });
  }
  server.setFile('file-image', { bytes: tinyPng(), contentType: 'image/png' });
  server.setFile('file-audio', { bytes: tinyWav(), contentType: 'audio/wav' });
  server.setFile('file-video', { bytes: tinyMp4(), contentType: 'video/mp4' });
});
afterAll(async () => {
  await server.close();
  rmSync(workspace, { recursive: true, force: true });
});

const files = () =>
  fileCreationToolkit({
    workspace,
    permissions: GRANT,
    port: httpFileCreation(server.url, () => TOKEN),
  });
const create = (name: string, args: Record<string, unknown>) =>
  files().execute({
    toolName: 'workspace.create-file',
    operation: 'create',
    arguments: { path: name, text: '# Title\n\nHello', ...args },
  });
const saved = (name: string): Buffer => readFileSync(path.join(workspace, name));

describe('documents: request, download, check and save against a local fake server', () => {
  it('pdf is saved and parses', async () => {
    expect(await create('out/a.pdf', {})).toMatchObject({ created: true, format: 'pdf' });
    expect(pdfProblem(saved('out/a.pdf'))).toBe('');
  });

  it.each([
    ['docx', 'word/document.xml'],
    ['xlsx', 'xl/worksheets/sheet1.xml'],
    ['pptx', 'ppt/presentation.xml'],
  ])(
    '%s is saved, unzips with valid CRCs and every part is well-formed XML',
    async (format, main) => {
      expect(await create(`out/a.${format}`, {})).toMatchObject({ created: true, format });
      const parts = await zipParts(saved(`out/a.${format}`));
      expect(parts.has('[Content_Types].xml')).toBe(true);
      expect(parts.get(main)).toContain('Hello from the local lab');
      for (const [name, text] of parts) expect(parseXml(text).problem, name).toBe('');
    },
  );

  it('markdown to html is saved as a well-formed page with the heading', async () => {
    expect(await create('out/a.html', {})).toMatchObject({ created: true, format: 'html' });
    const html = saved('out/a.html').toString('utf8');
    expect(parseXml(html.replace('<!doctype html>', '')).problem).toBe('');
    expect(html).toContain('<h1>Title</h1>');
  });

  it('sent the text and the sign-in to the fake, and followed no other address', () => {
    expect(server.log.exports.map((entry) => entry.format)).toEqual(
      expect.arrayContaining(['PDF', 'DOCX', 'XLSX', 'PPTX', 'HTML']),
    );
    expect(server.log.exports.every((entry) => entry.auth === `Bearer ${TOKEN}`)).toBe(true);
    expect(server.log.exports[0]?.content).toContain('# Title');
    expect(server.log.requests.every((line) => /^(GET|POST|PATCH) \//u.test(line))).toBe(true);
  });

  it('refuses bytes that are not the format, and a macro workbook, and saves nothing', async () => {
    server.setFile('docx', {
      bytes: Buffer.from('<html>proxy error</html>'),
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    expect(await create('bad/a.docx', {})).toMatchObject({ created: false, reason: 'bad-file' });
    server.setFile('xlsx', {
      bytes: Buffer.concat([await tinyXlsx(), Buffer.from('vbaProject.bin')]),
      contentType: FILE_CREATION_FORMATS.xlsx.mimeType,
    });
    expect(await create('bad/a.xlsx', {})).toMatchObject({ created: false, reason: 'bad-file' });
    server.setFile('pdf', { bytes: tinyPdf(), contentType: 'text/html' });
    expect(await create('bad/a.pdf', {})).toMatchObject({ created: false, reason: 'bad-file' });
    expect(() => saved('bad/a.docx')).toThrow();
    expect(() => saved('bad/a.pdf')).toThrow();
  });
});

const media = () =>
  mediaCreationToolkit({
    workspace,
    permissions: GRANT,
    port: httpMediaCreation(server.url, () => TOKEN, fetch, { pollMs: 5 }),
  });
const make = (kind: string, model: string, name: string, extra: Record<string, unknown> = {}) =>
  media().execute({
    toolName: 'workspace.create-media',
    operation: kind,
    arguments: { model, prompt: 'tiny', path: name, ...extra },
  });

describe('media: request, download, type check and save against a local fake server', () => {
  it('image is saved and every PNG chunk checks out', async () => {
    expect(await make('image', 'GEMINI/gemini-2.5-flash-image', 'm/a.png')).toMatchObject({
      created: true,
      saved: 'm/a.png',
    });
    expect(pngProblem(saved('m/a.png'))).toBe('');
  });

  it('audio is saved and its WAV header sizes match', async () => {
    expect(await make('audio', 'GEMINI/gemini-2.5-flash-preview-tts', 'm/a.wav')).toMatchObject({
      created: true,
      saved: 'm/a.wav',
    });
    expect(wavProblem(saved('m/a.wav'))).toBe('');
  });

  it('video is saved and its MP4 boxes add up to the file', async () => {
    expect(
      await make('video', 'GEMINI/veo-3.0-fast-generate', 'm/a.mp4', { seconds: 4 }),
    ).toMatchObject({ created: true, saved: 'm/a.mp4' });
    expect(mp4Boxes(saved('m/a.mp4'))).toEqual(['ftyp', 'moov', 'mdat']);
  });

  it('corrects a wrong extension to the real type, and sends the sign-in on every download', async () => {
    expect(await make('image', 'GEMINI/gemini-2.5-flash-image', 'm/b.jpg')).toMatchObject({
      created: true,
      saved: 'm/b.png',
    });
    expect(server.log.downloads.every((auth) => auth === `Bearer ${TOKEN}`)).toBe(true);
  });

  it('refuses a picture that comes back for a video request, and saves nothing', async () => {
    server.setFile('file-video', { bytes: tinyPng(), contentType: 'video/mp4' });
    const result = await make('video', 'GEMINI/veo-3.0-fast-generate', 'm/bad.mp4');
    expect(result).toMatchObject({ created: false });
    expect(() => saved('m/bad.mp4')).toThrow();
  });
});
