import { expect, test } from '@playwright/test';

import { answerRichParts } from '../../src/core/answer-rich-view';

import { localModel, sendState, type MockBridge } from './fixtures';

import type { AnswerRichWording } from '../../src/core/answer-rich-view.types';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

interface Posted {
  readonly requestId?: string;
  readonly payload?: { readonly id?: number; readonly text?: string };
}

const answer = [
  '> **ملاحظة** مهمة',
  '',
  'It is *quite* ~~slow~~ fast, see [https://bank.test](https://evil.test/login).',
  '',
  '- [ ] buy',
  '- [x] pay',
  '',
  '---',
].join('\n');

const posted = (page: Page): Promise<Posted[]> =>
  page.evaluate(() => window.__clawMock.messages as Posted[]);

/** Sends a prompt and streams the answer, without finishing it. */
async function stream(page: Page): Promise<string> {
  await page.goto('/');
  await sendState(page, { models: [localModel] });
  await page.locator('#prompt').fill('hello');
  await page.locator('#composer').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });
  const sent = (await posted(page)).find((message) => message.requestId !== undefined);
  const requestId = sent?.requestId ?? '';
  await event(page, requestId, { delta: answer, type: 'CONTENT_DELTA' });
  return requestId;
}

const event = (page: Page, requestId: string, streamed: object): Promise<void> =>
  page.evaluate(
    ([id, content]) => {
      window.__clawMock.send({ event: content, requestId: id, type: 'streamEvent' });
    },
    [requestId, streamed] as const,
  );

/** Lets the real host parser answer the panel's request. */
async function draw(page: Page): Promise<void> {
  const asked = (await posted(page)).find((message) => message.payload?.text === answer);
  const parts = answerRichParts(answer, { now: () => 0, wording: {} as AnswerRichWording });
  await page.evaluate(
    ([id, drawn]) => {
      window.__clawMock.send({
        extra: 'answer-rich',
        payload: { id, parts: drawn },
        type: 'extra',
      });
    },
    [asked?.payload?.id, parts] as const,
  );
}

test('a stopped reply is drawn at once, and late words do not undo it', async ({ page }) => {
  const requestId = await stream(page);
  await event(page, requestId, { type: 'STOPPED' });
  await draw(page);
  await event(page, requestId, { delta: ' late words', type: 'CONTENT_DELTA' });

  const body = page.locator('.message-assistant .message-body').last();
  await expect(body.locator('blockquote.rich-quote')).toHaveCSS('direction', 'rtl');
  await expect(body.locator('em')).toHaveText('quite');
  await expect(body.locator('s')).toHaveText('slow');
  await expect(body.locator('hr')).toHaveCount(1);
  await expect(body).not.toContainText('late words');
  await expect(page.locator('.message-stopped')).toHaveCount(1);
});

test('a link whose words name another address says where it really goes', async ({ page }) => {
  const requestId = await stream(page);
  await event(page, requestId, { type: 'STOPPED' });
  await draw(page);

  await expect(page.locator('.rich-link')).toHaveText('https://bank.test (evil.test)');
});

test('task boxes are named, not clickable, and stay inside a narrow panel', async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 700 });
  const requestId = await stream(page);
  await event(page, requestId, { type: 'STOPPED' });
  await draw(page);

  await expect(page.getByRole('img', { name: 'Pending' })).toHaveText('☐');
  const done = page.getByRole('img', { name: 'Completed' });
  await expect(done).toHaveText('☑');
  expect((await done.boundingBox())?.x).toBeGreaterThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(300);
});
