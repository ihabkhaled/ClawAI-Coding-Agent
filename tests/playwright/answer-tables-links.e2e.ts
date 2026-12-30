import { expect, test } from '@playwright/test';

import { answerDirection } from '../../src/core/answer-direction';
import { answerRichParts } from '../../src/core/answer-rich-view';

import { localModel, sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const answer = [
  'Epic تعلن نهاية الحقبة، والتفاصيل في [الدليل](https://example.com/guide).',
  '',
  '| النموذج | Size |',
  '|---|--:|',
  '| qwen2.5-coder | 7B |',
  '| <img src=x onerror=alert(1)> | 32B |',
  '',
  '- الأول',
  '- the second item',
  '',
  'This paragraph is English.',
].join('\n');

interface Posted {
  readonly type: string;
  readonly extra?: string;
  readonly requestId?: string;
  readonly payload?: { readonly id?: number; readonly text?: string; readonly open?: string };
}

const posted = (page: Page): Promise<Posted[]> =>
  page.evaluate(() => window.__clawMock.messages as Posted[]);

/** Sends a prompt, finishes it with the answer, and lets the real host parser draw it. */
async function showAnswer(page: Page): Promise<void> {
  await page.goto('/');
  await sendState(page, { models: [localModel] });
  await page.locator('#prompt').fill('sizes');
  await page.locator('#composer').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });
  const sent = (await posted(page)).find((message) => message.requestId !== undefined);
  await page.evaluate(
    ([requestId, content]) => {
      window.__clawMock.send({ type: 'result', requestId, result: { content } });
    },
    [sent?.requestId ?? '', answer],
  );
  const asked = (await posted(page)).find((message) => message.payload?.text === answer);
  const parts = answerRichParts(answer, {
    now: () => 0,
    wording: {
      connection: () => '',
      chartName: () => '',
      flowchartName: () => '',
      labelledConnection: () => '',
      sequenceName: () => '',
    },
  });
  await page.evaluate(
    (payload) => {
      window.__clawMock.send({ type: 'extra', extra: 'answer-rich', payload });
    },
    { id: asked?.payload?.id, parts, direction: answerDirection(parts) },
  );
}

test('lays out an Arabic answer with a real table and a link the host opens', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('dialog', (dialog) => problems.push(dialog.message()));
  await page.setViewportSize({ width: 320, height: 700 });
  await showAnswer(page);

  const body = page.locator('.message-assistant .message-body');
  await expect(body).toHaveAttribute('dir', 'rtl');
  await expect(body.locator('table')).toHaveCSS('direction', 'rtl');
  await expect(body.locator('table img')).toHaveCount(0);
  await expect(body.locator('td').nth(2)).toHaveText('<img src=x onerror=alert(1)>');
  await expect(body.locator('p').last()).toHaveCSS('direction', 'ltr');
  await expect(body.locator('li').last()).toHaveCSS('direction', 'rtl');
  await expect(body.locator('li bdi')).toHaveCSS('direction', 'ltr');

  // Right to left: the first column is drawn on the right.
  const [first, second] = await Promise.all([
    body.locator('th').nth(0).boundingBox(),
    body.locator('th').nth(1).boundingBox(),
  ]);
  expect(first?.x ?? 0).toBeGreaterThan(second?.x ?? 0);
  // A wide table scrolls in its own box, never the panel.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  const link = body.getByRole('link', { name: 'الدليل' });
  await expect(link).not.toHaveAttribute('href');
  await expect(link).toHaveAttribute('title', 'https://example.com/guide');
  const url = page.url();
  await link.click();
  await link.focus();
  await page.keyboard.press('Enter');
  const opened = (await posted(page)).filter((message) => message.payload?.open !== undefined);
  expect(opened.map((message) => message.payload?.open)).toEqual([
    'https://example.com/guide',
    'https://example.com/guide',
  ]);
  expect(page.url()).toBe(url);
  await page.screenshot({ path: 'test-results/answer-tables-links.png' });
  expect(problems).toEqual([]);
});
