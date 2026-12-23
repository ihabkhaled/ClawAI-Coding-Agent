import { describe, expect, it, vi } from 'vitest';

import { hashBrowserArtifact } from '../../src/core/browser-operation';
import { BrowserEvidenceRecorder } from '../../src/services/browser-evidence-recorder';
import { BrowserEvidenceStore } from '../../src/services/browser-evidence-store';

import { memoryFiles, PNG } from './browser-evidence.helpers';

import type { BrowserEvidenceReport } from '../../src/core/browser-evidence-report.types';
import type { BrowserEvidencePage } from '../../src/services/browser-evidence-recorder.types';
import type { BrowserCall } from '../../src/services/browser-evidence-tap.types';

const RUN = 'run-0001';
const REPORT = 'report-1';

function call(operation: string, runId = RUN): BrowserCall {
  return { runId, operation, browserSessionId: 'browser-1' };
}

function evidence(extra: Record<string, unknown> = {}): unknown {
  return { evidence: { timestamp: '2026-12-23T10:00:00.000Z', ...extra }, result: {} };
}

function screenshotEvidence(): unknown {
  return evidence({ artifactPath: 'browser-1/home.png', artifactHash: hashBrowserArtifact(PNG) });
}

function fakePage() {
  const listeners = new Map<string, Set<(value: unknown) => void>>();
  const page = {
    isClosed: () => false,
    on: (event: string, listener: (value: unknown) => void) => {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    off: (event: string, listener: (value: unknown) => void) => {
      listeners.get(event)?.delete(listener);
    },
  } as unknown as BrowserEvidencePage;
  const emit = (event: string, value: unknown): void => {
    for (const listener of listeners.get(event) ?? []) listener(value);
  };
  return {
    page,
    listening: () => [...listeners.values()].reduce((total, set) => total + set.size, 0),
    consoleError: (text: string) => {
      emit('console', { type: () => 'error', text: () => text });
    },
    response: (url: string, status: number) => {
      emit('requestfinished', {
        method: () => 'GET',
        url: () => url,
        failure: () => null,
        existingResponse: () => ({ status: () => status }),
      });
    },
  };
}

function setup(
  overrides: { zeroRetention?: () => boolean; ownerRun?: (id: string) => string } = {},
) {
  const files = memoryFiles();
  const store = new BrowserEvidenceStore({ files });
  const browser = fakePage();
  const reports: BrowserEvidenceReport[] = [];
  const warn = vi.fn();
  const recorder = new BrowserEvidenceRecorder(store, {
    latestPage: () => browser.page,
    zeroRetention: overrides.zeroRetention ?? (() => false),
    threadFor: () => Promise.resolve('thread-1'),
    ownerRun: overrides.ownerRun ?? ((runId) => runId),
    saved: async (report) => {
      reports.push(report);
    },
    warn,
    newReportId: () => REPORT,
  });
  return { browser, files, recorder, reports, store, warn };
}

describe('BrowserEvidenceRecorder', () => {
  it('gives one report with the steps, the screenshot and the errors of a run', async () => {
    const { browser, files, recorder, reports, warn } = setup();
    files.files.set('browser-1/home.png', PNG);

    recorder.started(call('new-tab'));
    recorder.completed(call('new-tab'), evidence());
    recorder.started(call('navigate'));
    browser.consoleError('boom token=abcdefgh');
    browser.response('https://app.example/api/user?code=one-time', 500);
    browser.response('https://app.example/fine', 200);
    recorder.completed(call('navigate'), evidence({ origin: 'https://app.example' }));
    recorder.completed(call('screenshot'), screenshotEvidence());
    await recorder.finish(RUN);

    expect(warn).not.toHaveBeenCalled();
    expect(reports).toHaveLength(1);
    const report = reports[0];
    expect(report?.threadId).toBe('thread-1');
    expect(report?.steps.map(({ operation }) => operation)).toEqual([
      'new-tab',
      'navigate',
      'screenshot',
    ]);
    expect(report?.steps[1]).toMatchObject({ consoleFailureCount: 1, networkFailureCount: 1 });
    expect(report?.steps[2]).toMatchObject({
      consoleFailureCount: 0,
      networkFailureCount: 0,
      screenshotId: 'step-3',
    });
    expect(report?.consoleEntries[0]?.message).toBe('boom token=[REDACTED]');
    expect(report?.networkEntries).toHaveLength(1);
    expect(report?.networkEntries[0]?.url).toBe('https://app.example/api/user');
    expect(files.files.get(`${REPORT}/step-3.png`)).toEqual(PNG);
    expect(browser.listening()).toBe(0);
    expect(recorder.activeRuns()).toEqual([]);
  });

  it('saves on close and again at the end, as one report that keeps its comments', async () => {
    const { recorder, reports, store } = setup();
    recorder.completed(call('new-tab'), evidence());
    recorder.completed(call('close'), evidence());
    await vi.waitFor(() => {
      expect(reports).toHaveLength(1);
    });
    const saved = await store.load(REPORT);
    if (saved === undefined) throw new Error('the report was not stored');
    await store.save(
      {
        ...saved,
        comments: [
          {
            commentId: 'comment-1',
            target: { kind: 'step', stepId: 'step-1' },
            text: 'Look here',
            createdAt: '2026-12-23T10:01:00.000Z',
          },
        ],
      },
      new Map(),
    );

    await recorder.finish(RUN);

    expect(new Set(reports.map(({ reportId }) => reportId))).toEqual(new Set([REPORT]));
    expect(reports.at(-1)?.comments).toHaveLength(1);
  });

  it('shows a failed step with its reason', async () => {
    const { recorder, reports } = setup();
    recorder.failed(call('navigate'), new Error('Browser page is unavailable'));
    await recorder.finish(RUN);

    expect(reports[0]?.steps).toMatchObject([
      { operation: 'navigate', failureText: 'Browser page is unavailable' },
    ]);
  });

  it('listens again when a later run uses a browser that stayed open', async () => {
    const { browser, recorder, reports } = setup();
    recorder.completed(call('new-tab'), evidence());
    await recorder.finish(RUN);

    recorder.started(call('navigate', 'run-0002'));
    browser.consoleError('second run');
    recorder.completed(call('navigate', 'run-0002'), evidence());
    await recorder.finish('run-0002');

    expect(reports.at(-1)?.consoleEntries.map(({ message }) => message)).toEqual(['second run']);
  });

  it('files the calls of a sub-agent under the run that started it', async () => {
    const { recorder, reports } = setup({ ownerRun: () => RUN });
    recorder.completed(call('navigate', 'sub-agent-run'), evidence());

    expect(recorder.activeRuns()).toEqual([RUN]);
    await recorder.finish(RUN);
    expect(reports).toHaveLength(1);
  });

  it('does not call a saved download a screenshot', async () => {
    const { files, recorder, reports } = setup();
    files.files.set('browser-1/home.png', PNG);
    recorder.completed(call('download'), screenshotEvidence());
    await recorder.finish(RUN);

    expect(reports[0]?.screenshots).toEqual([]);
  });

  it('ignores a result that is not browser evidence', async () => {
    const { recorder, reports } = setup();
    recorder.completed(call('wait-ready'), { receipt: {} });
    recorder.completed(call('navigate'), 'nonsense');
    await recorder.finish(RUN);

    expect(reports).toEqual([]);
  });

  it('keeps nothing once zero data retention is on', async () => {
    let active = false;
    const { browser, files, recorder, reports } = setup({ zeroRetention: () => active });
    files.files.set('browser-1/home.png', PNG);
    recorder.completed(call('new-tab'), evidence());
    recorder.completed(call('screenshot'), screenshotEvidence());
    await vi.waitFor(() => {
      expect(files.files.has(`${REPORT}/step-2.png`)).toBe(true);
    });

    active = true;
    recorder.started(call('navigate'));
    recorder.completed(call('navigate'), evidence());
    await recorder.finish(RUN);

    await vi.waitFor(() => {
      expect([...files.files.keys()]).toEqual(['browser-1/home.png']);
    });
    expect(reports).toEqual([]);
    expect(browser.listening()).toBe(0);
  });

  it('warns, and does not throw, when the report cannot be written', async () => {
    const { files, recorder, reports, warn } = setup();
    files.writeFile = () => Promise.reject(new Error('disk full'));
    recorder.completed(call('navigate'), evidence());
    await recorder.finish(RUN);

    expect(reports).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Browser evidence was not saved: disk full.');
  });
});
