import { expect, test } from '@playwright/test';

import { cloudModel, localModel, sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const sent = (page: Page, type: string): Promise<unknown[]> =>
  page.evaluate(
    (wanted) =>
      (window.__clawMock.messages as Record<string, unknown>[]).filter(
        (message) => message.type === wanted,
      ),
    type,
  );

const enter = (page: Page, selector: string, init: Record<string, unknown>): Promise<void> =>
  page.locator(selector).evaluate((node, options) => {
    node.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', ...options }),
    );
  }, init);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await sendState(page);
});

test('an input method still composing (229) does not send', async ({ page }) => {
  await page.locator('#prompt').fill('draft');
  await enter(page, '#prompt', { keyCode: 229 });
  expect(await sent(page, 'agent')).toHaveLength(0);
});

test('Shift+Enter with the mention list open adds a line', async ({ page }) => {
  const prompt = page.locator('#prompt');
  await prompt.fill('see @app');
  await page.evaluate(() => {
    window.__clawMock.send({ type: 'mentionSuggestions', start: 4, end: 8, paths: ['src/app.ts'] });
  });
  await expect(page.locator('#mentionPanel')).toBeVisible();
  await prompt.press('Shift+Enter');
  await expect(prompt).toHaveValue('see @app\n');
});

test('Enter in the question card free text answers', async ({ page }) => {
  await sendState(page, {
    questionRequest: {
      id: '7a1f0f3e-2b1e-4a9c-9a2a-9d1f5a2c8e11',
      header: 'Storage',
      question: 'Which store?',
      options: [{ label: 'Redis' }, { label: 'In-memory' }],
      allowOther: true,
    },
  });
  await page.locator('#questionOther').fill('SQLite');
  await page.locator('#questionOther').press('Enter');
  expect(await sent(page, 'answerQuestion')).toHaveLength(1);
});

test('composing Enter in the model search picks nothing', async ({ page }) => {
  await sendState(page, { models: [localModel, cloudModel] });
  await page.locator('#modelSelect').press('Enter');
  await page.locator('.picker-search').fill('claude');
  await enter(page, '.picker-search', { isComposing: true });
  await expect(page.locator('.picker-panel')).toBeVisible();
});
