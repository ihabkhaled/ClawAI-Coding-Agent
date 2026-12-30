import { expect, test } from '@playwright/test';

import { answerRichParts } from '../../src/core/answer-rich-view';

import { localModel, sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const answer = [
  'السرعة بالأرقام [1]:',
  '```chart',
  '{"chartType":"hbar","unit":"ms","series":[{"label":"سريع","value":10},{"label":"<b>x</b>","value":30}]}',
  '```',
].join('\n');

interface Posted {
  readonly extra?: string;
  readonly requestId?: string;
  readonly payload?: {
    readonly id?: number;
    readonly text?: string;
    readonly action?: string;
    readonly threadId?: string;
  };
}

const posted = (page: Page): Promise<Posted[]> =>
  page.evaluate(() => window.__clawMock.messages as Posted[]);

async function send(page: Page, message: unknown): Promise<void> {
  await page.evaluate((data) => {
    window.__clawMock.send(data);
  }, message);
}

test('a saved answer shows its chart, its sources and a file card', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await sendState(page, { models: [localModel] });
  await send(page, {
    type: 'historyLoaded',
    messages: [{ id: 'm1', role: 'ASSISTANT', content: answer }],
  });
  const asked = (await posted(page)).find((message) => message.payload?.text === answer);
  const parts = answerRichParts(answer, {
    now: () => 0,
    wording: {
      chartName: () => 'Chart',
      connection: () => '',
      flowchartName: () => '',
      labelledConnection: () => '',
      sequenceName: () => '',
    },
  });
  await send(page, {
    type: 'extra',
    extra: 'answer-rich',
    payload: { id: asked?.payload?.id, parts, direction: 'rtl' },
  });
  await send(page, {
    type: 'extra',
    extra: 'answer-attachments',
    payload: {
      entries: [
        {
          messageId: 'm1',
          files: [{ kind: 'image', id: 'img-1' }],
          sources: [{ index: 1, title: 'المصدر', url: 'https://a.test/x', host: 'a.test' }],
        },
      ],
    },
  });

  await expect(page.locator('.rich-canvas svg rect.rich-series-1')).toHaveCount(2);
  await expect(page.locator('.rich-canvas b')).toHaveCount(0);
  // The chart fits the panel: nothing of it waits behind a sideways scroll.
  expect(
    await page.locator('.rich-canvas').evaluate((node) => node.scrollWidth - node.clientWidth),
  ).toBeLessThanOrEqual(0);
  await expect(page.locator('.answer-file')).toContainText('image');
  await page.locator('.answer-sources summary').click();
  await expect(page.locator('.answer-source')).toContainText('a.test');
  await page.locator('.answer-file button').first().click();
  expect((await posted(page)).some((message) => message.payload?.action === 'open')).toBe(true);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a finished answer gets its sources without a reload', async ({ page }) => {
  await page.goto('/');
  await sendState(page, { models: [localModel] });
  await page.locator('#prompt').fill('question');
  await page.locator('#composer').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });
  const sent = (await posted(page)).find((message) => message.requestId !== undefined);
  // The sidebar has no session of its own; this message is how it knows its conversation.
  await send(page, { type: 'sidebarThread', threadId: 'thread-1' });
  await send(page, {
    type: 'result',
    requestId: sent?.requestId,
    result: { content: 'Done [1].' },
  });
  expect(
    (await posted(page)).filter((message) => message.extra === 'answer-attachments').at(-1)
      ?.payload,
  ).toEqual({ threadId: 'thread-1', answer: 'Done [1].' });
  await send(page, {
    type: 'extra',
    extra: 'answer-attachments',
    payload: {
      live: 'm9',
      entries: [
        {
          messageId: 'm9',
          files: [],
          sources: [{ index: 1, title: 'Guide', url: 'https://a.test/x', host: 'a.test' }],
        },
      ],
    },
  });

  await expect(page.locator('.answer-sources summary')).toHaveText('Sources (1)');
});
