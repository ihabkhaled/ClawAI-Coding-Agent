import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { RuntimeUiProjector } from '../../src/services/runtime-ui-projection';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { OutputLogger } from '../../src/infrastructure/output-logger';
import type { ChatViewProvider } from '../../src/webview/chat-view-provider';

const journal = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL('../fixtures/journals/runtime-completed-run.journal.json', import.meta.url),
    ),
    'utf8',
  ),
) as RuntimeEvent[];

function event(type: string, payload: Record<string, unknown> = {}): RuntimeEvent {
  const [first] = journal;
  if (first === undefined) throw new Error('the captured journal fixture is empty');
  return { ...first, type, payload };
}

const preview = (text: string, turnId = 'turn_preview_000001', hidden?: boolean): RuntimeEvent =>
  event('model.preview', { turnId, text, ...(hidden === undefined ? {} : { hidden }) });

function harness() {
  const view = {
    postEvent: vi.fn().mockResolvedValue(undefined),
    postResult: vi.fn().mockResolvedValue(undefined),
    postError: vi.fn().mockResolvedValue(undefined),
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const projector = new RuntimeUiProjector(
    () => view as unknown as ChatViewProvider,
    logger as unknown as OutputLogger,
    'request-1',
  );
  const posted = (): unknown[] =>
    view.postEvent.mock.calls
      .map(([message]) => message as { type: string; text?: string; delta?: string })
      .filter(({ type }) => type === 'ANSWER_PREVIEW' || type === 'CONTENT_DELTA')
      .map((message) => message.delta ?? `preview:${message.text ?? ''}`);
  return { projector, view, logger, posted };
}

describe('live answer preview', () => {
  it('grows, is removed before the real answer, and is never part of it', async () => {
    const { projector, view, posted, logger } = harness();
    projector.project(preview('Hel'));
    projector.project(preview('lo'));
    projector.project(event('model.delta', { turnId: 'turn_answer_0000001', text: 'Hello!' }));
    projector.project(event('run.completed'));
    await projector.settle();

    expect(posted()).toEqual(['preview:Hel', 'preview:Hello', 'preview:', 'Hello!']);
    expect(view.postResult).toHaveBeenCalledWith({ content: 'Hello!' }, 'request-1');
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('Hel');
  });

  it.each([
    ['the server withdraws it', preview('', 'turn_preview_000001', true)],
    ['a tool is requested', event('tool.requested', { invocationId: 'i-1', toolName: 'x.y' })],
    ['the run fails', event('run.failed')],
  ])('is removed when %s', (_name, ending) => {
    const { projector, posted } = harness();
    projector.project(preview('Working'));
    projector.project(ending);

    expect(posted()).toEqual(['preview:Working', 'preview:']);
  });

  it('is removed by Stop', async () => {
    const { projector, posted } = harness();
    projector.project(preview('Working'));
    const stop = new AbortController();
    stop.abort();
    await projector.settleStopped(stop.signal);

    expect(posted()).toEqual(['preview:Working', 'preview:']);
  });

  it('starts over for a new turn and ignores a malformed event', () => {
    const { projector, posted } = harness();
    projector.project(preview('first'));
    projector.project(preview('second', 'turn_preview_000002'));
    projector.project(event('model.preview', { turnId: 7, text: {} }));

    expect(posted()).toEqual(['preview:first', 'preview:second']);
  });

  it('writes the preview as text only', () => {
    const chat = readFileSync(
      fileURLToPath(new URL('../../media/chat.js', import.meta.url)),
      'utf8',
    );
    const body = chat.slice(chat.indexOf('function showAnswerPreview'));
    const source = body.slice(0, body.indexOf('\n}\n'));

    expect(source).toContain('preview.textContent = text');
    expect(source).not.toContain('innerHTML');
  });
});
