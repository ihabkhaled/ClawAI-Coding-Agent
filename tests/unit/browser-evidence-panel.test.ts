import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
}));

import { hashBrowserArtifact } from '../../src/core/browser-operation';
import { BrowserEvidencePanel } from '../../src/services/browser-evidence-panel';
import { BrowserEvidenceStore } from '../../src/services/browser-evidence-store';

import { memoryFiles, PNG } from './browser-evidence.helpers';

import type { BrowserEvidenceReport } from '../../src/core/browser-evidence-report.types';
import type {
  BrowserEvidenceFollowUp,
  BrowserEvidenceIndexEntry,
  BrowserEvidencePanelMessage,
} from '../../src/services/browser-evidence-panel.types';

const REPORT: BrowserEvidenceReport = {
  reportId: 'report-1',
  sessionId: 'browser-1',
  threadId: 'thread-1',
  createdAt: '2026-12-23T10:00:00.000Z',
  steps: [
    {
      stepId: 'step-1',
      operation: 'screenshot',
      timestamp: '2026-12-23T10:00:00.000Z',
      screenshotId: 'step-1',
      consoleFailureCount: 0,
      networkFailureCount: 0,
    },
  ],
  screenshots: [
    {
      screenshotId: 'step-1',
      stepId: 'step-1',
      relativePath: 'report-1/step-1.png',
      hash: hashBrowserArtifact(PNG),
    },
  ],
  consoleEntries: [],
  networkEntries: [],
  comments: [],
};

async function setup(options: { images?: boolean; offline?: boolean } = {}) {
  const files = memoryFiles();
  const store = new BrowserEvidenceStore({ files });
  await store.save(REPORT, new Map([['step-1', PNG]]));
  let entries: readonly BrowserEvidenceIndexEntry[] = [];
  const broadcast: BrowserEvidencePanelMessage[] = [];
  const replies: BrowserEvidencePanelMessage[] = [];
  const turns: BrowserEvidenceFollowUp[] = [];
  const prepareTurn = vi.fn((_threadId: string, _sessionId: string) => {
    if (options.offline === true) throw new Error('Connect first');
    return async (turn: BrowserEvidenceFollowUp) => {
      turns.push(turn);
    };
  });
  const panel = new BrowserEvidencePanel(store, {
    index: {
      read: () => entries,
      write: async (next) => {
        entries = next;
      },
    },
    broadcast: async (message) => {
      broadcast.push(message);
    },
    attachesImages: () => options.images ?? true,
    prepareTurn,
  });
  const source = {
    sessionId: 'panel-1',
    reply: async (message: BrowserEvidencePanelMessage) => {
      replies.push(message);
    },
  };
  return { broadcast, files, panel, prepareTurn, replies, source, store, turns };
}

const COMMENT = {
  kind: 'comment',
  reportId: 'report-1',
  target: { kind: 'screenshot', screenshotId: 'step-1' },
  text: 'The button is cut off',
};

describe('BrowserEvidencePanel', () => {
  it('shows a new report, and shows it again when its conversation is opened', async () => {
    const { broadcast, panel, replies, source } = await setup();
    await panel.saved(REPORT);
    await panel.handle({ kind: 'open', threadId: 'thread-1' }, source);
    await panel.handle({ kind: 'open', threadId: 'thread-2' }, source);

    expect(broadcast).toMatchObject([{ kind: 'report', threadId: 'thread-1' }]);
    expect(replies).toMatchObject([{ kind: 'report', report: { reportId: 'report-1' } }]);
  });

  it('hands over a screenshot as data, and null once the file has changed', async () => {
    const { files, panel, replies, source } = await setup();
    await panel.saved(REPORT);
    const request = { kind: 'image', reportId: 'report-1', screenshotId: 'step-1' };

    await panel.handle(request, source);
    files.files.set('report-1/step-1.png', new Uint8Array([...PNG, 2]));
    await panel.handle(request, source);

    expect(replies[0]).toMatchObject({
      source: `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`,
    });
    expect(replies[1]).toMatchObject({ source: null });
  });

  it('stores a comment and sends it, with its screenshot, to its own conversation', async () => {
    const { panel, prepareTurn, replies, source, store, turns } = await setup();
    await panel.saved(REPORT);
    await panel.handle(COMMENT, source);

    expect(prepareTurn).toHaveBeenCalledWith('thread-1', 'panel-1');
    expect(turns).toHaveLength(1);
    expect(turns[0]?.text).toContain('The button is cut off');
    expect(turns[0]?.screenshot).toEqual({ filename: 'browser-check-step-1.png', bytes: PNG });
    expect(replies).toEqual([{ kind: 'comment-sent' }]);
    expect((await store.load('report-1'))?.comments).toHaveLength(1);
  });

  it('sends the words alone when the picture must not be sent', async () => {
    const { panel, source, turns } = await setup({ images: false });
    await panel.saved(REPORT);
    await panel.handle(COMMENT, source);

    expect(turns).toHaveLength(1);
    expect(turns[0]).not.toHaveProperty('screenshot');
  });

  it('stores nothing when a turn cannot start', async () => {
    const { panel, replies, source, store } = await setup({ offline: true });
    await panel.saved(REPORT);
    await panel.handle(COMMENT, source);

    expect(replies).toEqual([{ kind: 'comment-failed', message: 'Connect first' }]);
    expect((await store.load('report-1'))?.comments).toEqual([]);
  });

  it('refuses an unknown report, a wrong target and a malformed message', async () => {
    const { panel, replies, source, turns } = await setup();
    // On disk, but not in this workspace's index.
    await panel.handle({ kind: 'image', reportId: 'report-1', screenshotId: 'step-1' }, source);
    await panel.handle(COMMENT, source);
    await panel.saved(REPORT);
    await panel.handle({ ...COMMENT, target: { kind: 'step', stepId: 'step-9' } }, source);
    await panel.handle({ ...COMMENT, text: '   ' }, source);
    await panel.handle({ kind: 'image', reportId: '../report-1' }, source);
    await panel.handle(undefined, source);

    expect(replies).toMatchObject([
      { kind: 'image', source: null },
      { kind: 'comment-failed' },
      { kind: 'comment-failed' },
    ]);
    expect(turns).toEqual([]);
  });
});
