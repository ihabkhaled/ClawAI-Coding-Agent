import { describe, expect, it } from 'vitest';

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
});
