import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const showInformationMessage = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d+)\}/gu, (_m, i: string) => args[Number(i)] ?? ''),
  },
  window: { showInformationMessage },
  workspace: { getConfiguration: () => ({ inspect: () => undefined }) },
}));

import { BrowserEvidenceFiles } from '../../src/infrastructure/browser-evidence-files';
import {
  BROWSER_EVIDENCE_OLD_FILES_KEY,
  protectOldFilesUntil,
  readOldFiles,
  settleOldFiles,
} from '../../src/services/browser-evidence-old-files';
import { BrowserEvidenceStore } from '../../src/services/browser-evidence-store';
import { registerBrowserEvidence } from '../../src/services/features/browser-evidence-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

// An update must not delete browser files the user already had: they were kept
// for ever before expiry existed, so the user is asked once.

const DAY_MS = 24 * 60 * 60 * 1000;

function memory() {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key: string) => values.get(key),
    update: async (key: string, value: unknown): Promise<void> => {
      values.set(key, value);
      return Promise.resolve();
    },
  };
}

describe('old browser files', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'claw-old-files-'));
    showInformationMessage.mockReset();
    await mkdir(join(root, 'session-old'));
    await writeFile(join(root, 'session-old', 'download.pdf'), 'pdf');
    const longAgo = new Date(Date.now() - 40 * DAY_MS);
    await utimes(join(root, 'session-old'), longAgo, longAgo);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function store(state: ReturnType<typeof memory>): BrowserEvidenceStore {
    return new BrowserEvidenceStore({
      files: new BrowserEvidenceFiles(root),
      retentionMs: 7 * DAY_MS,
      protectUntil: () => protectOldFilesUntil(state),
    });
  }

  it('removes nothing from before this version until the user has answered', async () => {
    const state = memory();
    expect(await store(state).cleanupExpired()).toEqual([]);
    expect(await readdir(root)).toEqual(['session-old']);
  });

  it('keeps the old folder after "Keep them" and the stamp stops it from expiring', async () => {
    const state = memory();
    await settleOldFiles({
      memory: state,
      store: store(state),
      ask: async () => Promise.resolve('keep'),
    });
    expect(readOldFiles(state)?.choice).toBe('keep');
    expect(await store(state).cleanupExpired()).toEqual([]);
    expect(await readdir(root)).toEqual(['session-old']);
  });

  it('removes the old folder after "Delete them"', async () => {
    const state = memory();
    await settleOldFiles({
      memory: state,
      store: store(state),
      ask: async () => Promise.resolve('delete'),
    });
    expect(await store(state).cleanupExpired()).toEqual(['session-old']);
    expect(await readdir(root)).toEqual([]);
  });

  it('asks again next time when the question is closed, and deletes nothing meanwhile', async () => {
    const state = memory();
    const ask = vi.fn(async () => Promise.resolve(undefined));
    await settleOldFiles({ memory: state, store: store(state), ask });
    expect(readOldFiles(state)?.choice).toBe('pending');
    expect(await store(state).cleanupExpired()).toEqual([]);
    await settleOldFiles({ memory: state, store: store(state), ask });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(await readdir(root)).toEqual(['session-old']);
  });

  it('does not ask twice once answered, and ignores a damaged saved value', async () => {
    const state = memory();
    const ask = vi.fn(async () => Promise.resolve('keep' as const));
    await settleOldFiles({ memory: state, store: store(state), ask });
    await settleOldFiles({ memory: state, store: store(state), ask });
    expect(ask).toHaveBeenCalledTimes(1);
    state.values.set(BROWSER_EVIDENCE_OLD_FILES_KEY, { startedAt: 'x', choice: 'delete' });
    expect(protectOldFilesUntil(state)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('never asks when there is nothing old, and report folders still expire', async () => {
    const state = memory();
    await rm(join(root, 'session-old'), { recursive: true });
    await mkdir(join(root, 'report-1'));
    await writeFile(join(root, 'report-1', 'report.json'), '{}');
    const longAgo = new Date(Date.now() - 40 * DAY_MS);
    await utimes(join(root, 'report-1'), longAgo, longAgo);
    const ask = vi.fn(async () => Promise.resolve('keep' as const));
    await settleOldFiles({ memory: state, store: store(state), ask });
    expect(ask).not.toHaveBeenCalled();
    expect(await store(state).cleanupExpired()).toEqual(['report-1']);
  });

  it('through the real feature: asks once with the folder, and deletes only on "Delete them"', async () => {
    showInformationMessage.mockResolvedValue('Keep them');
    const state = memory();
    const host = {
      chatView: { extras: { on: () => ({ dispose: () => undefined }) }, postExtra: vi.fn() },
      context: { workspaceState: state },
      coordinator: { captureAdmission: vi.fn(), runAgent: vi.fn() },
      logger: { warn: vi.fn() },
      state: {
        snapshot: { runtime: { activeRunId: undefined, runs: {} }, models: [] },
        subscribe: () => () => undefined,
      },
      studio: { browserArtifactRoot: root },
    } as unknown as FeatureHost;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const disposables = registerBrowserEvidence(host);
    // Nothing looks at the old files while the editor is still starting.
    await vi.advanceTimersByTimeAsync(59_000);
    expect(showInformationMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    vi.useRealTimers();
    await vi.waitFor(() => {
      expect(readOldFiles(state)?.choice).toBe('keep');
    });
    expect(showInformationMessage).toHaveBeenCalledTimes(1);
    const [text, keep, remove] = showInformationMessage.mock.calls[0] as string[];
    expect(text).toContain('7 days');
    expect(text).toContain(root);
    expect([keep, remove]).toEqual(['Keep them', 'Delete them']);
    expect(await readdir(root)).toEqual(['session-old']);
    for (const disposable of disposables) disposable.dispose();
  });
});
