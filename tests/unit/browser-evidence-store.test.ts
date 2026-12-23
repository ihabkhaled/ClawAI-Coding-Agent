import { describe, expect, it } from 'vitest';

import { hashBrowserArtifact } from '../../src/core/browser-operation';
import { BrowserEvidenceStore } from '../../src/services/browser-evidence-store';

import type { BrowserEvidenceReport } from '../../src/core/browser-evidence-report.types';
import type { BrowserEvidenceStoreFilePort } from '../../src/services/browser-evidence-store.types';

// Item 15, "Browser evidence walkthrough": the store writes screenshots and
// the report to a workspace-scoped folder, and removes what is past the
// retention window.

function report(overrides: Partial<BrowserEvidenceReport> = {}): BrowserEvidenceReport {
  return {
    reportId: 'report-1',
    sessionId: 'session-1',
    createdAt: '2026-12-05T08:00:00.000Z',
    steps: [],
    screenshots: [
      {
        screenshotId: 'shot-1',
        stepId: 'step-1',
        relativePath: 'session-1/shot.png',
        hash: 'sha256:a',
      },
    ],
    consoleEntries: [],
    networkEntries: [],
    comments: [],
    ...overrides,
  };
}

function fakeFiles(): BrowserEvidenceStoreFilePort & {
  files: Map<string, Uint8Array | string>;
  directoryMtimes: Map<string, number>;
} {
  const files = new Map<string, Uint8Array | string>();
  const directoryMtimes = new Map<string, number>();
  return {
    files,
    directoryMtimes,
    writeFile: async (relativePath, data) => {
      files.set(relativePath, data);
      const folder = relativePath.split('/')[0] ?? '';
      directoryMtimes.set(folder, Date.now());
      return Promise.resolve();
    },
    readFile: async (relativePath, maxBytes) => {
      const data = files.get(relativePath);
      if (data === undefined) return undefined;
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      return bytes.byteLength > maxBytes ? undefined : bytes;
    },
    listDirectories: async () =>
      Promise.resolve([...new Set([...files.keys()].map((path) => path.split('/')[0] ?? ''))]),
    directoryModifiedAt: async (relativePath) => Promise.resolve(directoryMtimes.get(relativePath)),
    removeDirectory: async (relativePath) => {
      for (const key of [...files.keys()]) {
        if (key.startsWith(`${relativePath}/`)) files.delete(key);
      }
      directoryMtimes.delete(relativePath);
      return Promise.resolve();
    },
  };
}

describe('BrowserEvidenceStore', () => {
  it('writes a screenshot it has bytes for, rewriting its stored path', async () => {
    const files = fakeFiles();
    const store = new BrowserEvidenceStore({ files });

    const stored = await store.save(report(), new Map([['shot-1', new Uint8Array([1, 2, 3])]]));

    expect(stored.screenshots[0]?.relativePath).toBe('report-1/shot-1.png');
    expect(files.files.get('report-1/shot-1.png')).toEqual(new Uint8Array([1, 2, 3]));
    expect(files.files.has('report-1/report.json')).toBe(true);
  });

  it('keeps a screenshot unchanged when no bytes were supplied for it', async () => {
    const files = fakeFiles();
    const store = new BrowserEvidenceStore({ files });

    const stored = await store.save(report(), new Map());

    expect(stored.screenshots[0]?.relativePath).toBe('session-1/shot.png');
  });

  it('refuses a report whose id is not a safe folder name', async () => {
    const store = new BrowserEvidenceStore({ files: fakeFiles() });

    await expect(store.save(report({ reportId: '../escape' }), new Map())).rejects.toThrow(
      'safe folder name',
    );
  });

  it('removes a report folder past the retention window', async () => {
    const files = fakeFiles();
    const store = new BrowserEvidenceStore({
      files,
      retentionMs: 1_000,
      now: () => 10_000,
    });
    files.directoryMtimes.set('report-1', 5_000);
    files.files.set('report-1/report.json', '{}');

    const removed = await store.cleanupExpired();

    expect(removed).toEqual(['report-1']);
    expect(files.files.has('report-1/report.json')).toBe(false);
  });

  it('keeps a report folder still inside the retention window', async () => {
    const files = fakeFiles();
    const store = new BrowserEvidenceStore({
      files,
      retentionMs: 10_000,
      now: () => 10_000,
    });
    files.directoryMtimes.set('report-1', 5_000);
    files.files.set('report-1/report.json', '{}');

    const removed = await store.cleanupExpired();

    expect(removed).toEqual([]);
    expect(files.files.has('report-1/report.json')).toBe(true);
  });

  it('reads back the report it wrote, and nothing damaged or renamed', async () => {
    const files = fakeFiles();
    const store = new BrowserEvidenceStore({ files });
    const stored = await store.save(report(), new Map());

    expect(await store.load('report-1')).toEqual(stored);

    files.files.set('report-2/report.json', JSON.stringify(stored));
    files.files.set('report-3/report.json', '{"reportId":');
    files.files.set(
      'report-4/report.json',
      JSON.stringify({ ...stored, reportId: 'report-4', unexpected: true }),
    );
    expect(await store.load('report-2')).toBeUndefined();
    expect(await store.load('report-3')).toBeUndefined();
    expect(await store.load('report-4')).toBeUndefined();
    expect(await store.load('../report-1')).toBeUndefined();
    expect(await store.load('session-1')).toBeUndefined();
  });

  it('copies a screenshot only while it is the PNG the evidence attests to', async () => {
    const files = fakeFiles();
    const store = new BrowserEvidenceStore({ files });
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
    const text = new TextEncoder().encode('not a picture');
    files.files.set('session-1/shot.png', png);
    files.files.set('session-1/page.png', text);
    const relativePath = 'session-1/shot.png';

    expect(
      await store.keepScreenshot('report-1', 'step-1', {
        relativePath,
        hash: hashBrowserArtifact(png),
      }),
    ).toBe('report-1/step-1.png');
    expect(files.files.get('report-1/step-1.png')).toEqual(png);
    expect(
      await store.keepScreenshot('report-1', 'step-2', { relativePath, hash: 'sha256:other' }),
    ).toBeUndefined();
    expect(
      await store.keepScreenshot('report-1', 'step-3', {
        relativePath: 'session-1/page.png',
        hash: hashBrowserArtifact(text),
      }),
    ).toBeUndefined();
  });

  it('keeps the newest thirty reports and never counts a browser session folder', async () => {
    const files = fakeFiles();
    const store = new BrowserEvidenceStore({ files, retentionMs: 1_000, now: () => 100 });
    for (let index = 0; index < 32; index += 1) {
      const name = `report-${String(index)}`;
      files.files.set(`${name}/report.json`, '{}');
      files.directoryMtimes.set(name, index);
    }
    files.files.set('session-1/shot.png', '');
    files.directoryMtimes.set('session-1', 0);

    expect([...(await store.cleanupExpired())].sort()).toEqual(['report-0', 'report-1']);
    expect(files.files.has('session-1/shot.png')).toBe(true);
  });

  it('goes on removing when one folder cannot be removed', async () => {
    const files = fakeFiles();
    for (const name of ['session-1', 'session-2']) {
      files.files.set(`${name}/shot.png`, '');
      files.directoryMtimes.set(name, 0);
    }
    const store = new BrowserEvidenceStore({
      files: {
        ...files,
        removeDirectory: (name) =>
          name === 'session-1' ? Promise.reject(new Error('in use')) : files.removeDirectory(name),
      },
      retentionMs: () => 1_000,
      now: () => 5_000,
    });

    expect(await store.cleanupExpired()).toEqual(['session-2']);
  });
});
