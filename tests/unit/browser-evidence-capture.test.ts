import { describe, expect, it } from 'vitest';

import { BrowserEvidenceCapture } from '../../src/infrastructure/browser-evidence-capture';

import type {
  BrowserEvidenceCaptureConsoleMessage,
  BrowserEvidenceCapturePage,
  BrowserEvidenceCaptureRequest,
} from '../../src/infrastructure/browser-evidence-capture.types';

// Item 15, "Browser evidence walkthrough": console and network capture is new
// work (`playwright-browser-state-capture.ts` has none), so this adapter is
// the only place that attaches a listener to the page for it.

type Listener = (event: unknown) => void;

function fakePage(): {
  page: BrowserEvidenceCapturePage;
  emitConsole: (message: BrowserEvidenceCaptureConsoleMessage) => void;
  emitPageError: (error: Error) => void;
  emitRequestFinished: (request: BrowserEvidenceCaptureRequest) => void;
  emitRequestFailed: (request: BrowserEvidenceCaptureRequest) => void;
  listenerCount: () => number;
} {
  const listeners = new Map<string, Set<Listener>>();
  const on = (event: string, listener: Listener): void => {
    const set = listeners.get(event) ?? new Set();
    set.add(listener);
    listeners.set(event, set);
  };
  const off = (event: string, listener: Listener): void => {
    listeners.get(event)?.delete(listener);
  };
  const page = { on, off } as BrowserEvidenceCapturePage;
  function emit(event: string, value: unknown): void {
    for (const listener of listeners.get(event) ?? []) listener(value);
  }
  return {
    page,
    emitConsole: (message) => {
      emit('console', message);
    },
    emitPageError: (error) => {
      emit('pageerror', error);
    },
    emitRequestFinished: (request) => {
      emit('requestfinished', request);
    },
    emitRequestFailed: (request) => {
      emit('requestfailed', request);
    },
    listenerCount: () => [...listeners.values()].reduce((total, set) => total + set.size, 0),
  };
}

function consoleMessage(type: string, text: string): BrowserEvidenceCaptureConsoleMessage {
  return { type: () => type, text: () => text };
}

function request(
  overrides: Partial<BrowserEvidenceCaptureRequest> = {},
): BrowserEvidenceCaptureRequest {
  return {
    method: () => 'GET',
    url: () => 'https://example.com/',
    failure: () => null,
    existingResponse: () => null,
    ...overrides,
  };
}

describe('BrowserEvidenceCapture', () => {
  it('collects console messages with their level and text', () => {
    const fake = fakePage();
    const capture = new BrowserEvidenceCapture(fake.page, { now: () => 'T' });

    fake.emitConsole(consoleMessage('error', 'boom'));
    fake.emitConsole(consoleMessage('log', 'fine'));

    expect(capture.collect().consoleEntries).toEqual([
      { timestamp: 'T', level: 'error', message: 'boom' },
      { timestamp: 'T', level: 'log', message: 'fine' },
    ]);
  });

  it('collects a finished request with its response status', () => {
    const fake = fakePage();
    const capture = new BrowserEvidenceCapture(fake.page, { now: () => 'T' });

    fake.emitRequestFinished(
      request({
        url: () => 'https://example.com/api',
        existingResponse: () => ({ status: () => 404 }),
      }),
    );

    expect(capture.collect().networkEntries).toEqual([
      { timestamp: 'T', method: 'GET', url: 'https://example.com/api', status: 404 },
    ]);
  });

  it('collects a failed request with its failure text and no status', () => {
    const fake = fakePage();
    const capture = new BrowserEvidenceCapture(fake.page, { now: () => 'T' });

    fake.emitRequestFailed(request({ failure: () => ({ errorText: 'net::ERR_FAILED' }) }));

    expect(capture.collect().networkEntries).toEqual([
      {
        timestamp: 'T',
        method: 'GET',
        url: 'https://example.com/',
        failureText: 'net::ERR_FAILED',
      },
    ]);
  });

  it('stops collecting and detaches its listeners once stopped', () => {
    const fake = fakePage();
    const capture = new BrowserEvidenceCapture(fake.page, { now: () => 'T' });
    expect(fake.listenerCount()).toBe(4);

    capture.stop();
    fake.emitConsole(consoleMessage('error', 'after stop'));

    expect(fake.listenerCount()).toBe(0);
    expect(capture.collect().consoleEntries).toEqual([]);
  });

  it('collects an exception the page never caught', () => {
    const fake = fakePage();
    const capture = new BrowserEvidenceCapture(fake.page, { now: () => 'T' });

    fake.emitPageError(new Error('x is not defined'));

    expect(capture.collect().consoleEntries).toEqual([
      { timestamp: 'T', level: 'error', message: 'x is not defined' },
    ]);
  });

  it('keeps an error that arrives after more ordinary traffic than the cap holds', () => {
    const fake = fakePage();
    const capture = new BrowserEvidenceCapture(fake.page, { now: () => 'T', errorsOnly: true });

    for (let index = 0; index < 400; index += 1) {
      fake.emitConsole(consoleMessage('log', 'fine'));
      fake.emitRequestFinished(request({ existingResponse: () => ({ status: () => 200 }) }));
    }
    fake.emitConsole(consoleMessage('error', 'boom'));
    fake.emitRequestFinished(request({ existingResponse: () => ({ status: () => 500 }) }));

    const { consoleEntries, networkEntries } = capture.collect();
    expect(consoleEntries.map(({ message }) => message)).toEqual(['boom']);
    expect(networkEntries.map(({ status }) => status)).toEqual([500]);
  });

  it('never collects past its entry caps', () => {
    const fake = fakePage();
    const capture = new BrowserEvidenceCapture(fake.page, { now: () => 'T' });

    for (let index = 0; index < 400; index += 1) {
      fake.emitConsole(consoleMessage('log', `line ${String(index)}`));
      fake.emitRequestFinished(request());
    }

    const { consoleEntries, networkEntries } = capture.collect();
    expect(consoleEntries.length).toBeLessThanOrEqual(300);
    expect(networkEntries.length).toBeLessThanOrEqual(300);
  });
});
