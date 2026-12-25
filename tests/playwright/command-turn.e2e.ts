import { expect, test } from '@playwright/test';

import { sendState } from './fixtures';

/**
 * A turn started by an editor command (ask about a selection, review) is not typed in the
 * composer, so the host announces it with `commandTurn`; without that the answer has no place.
 */
const REQUEST_ID = '33333333-3333-4333-8333-333333333333';

test('shows the question and the answer of an editor command', async ({ page }) => {
  await page.goto('/');
  await sendState(page);
  await page.evaluate((requestId) => {
    window.__clawMock.send({
      type: 'commandTurn',
      requestId,
      content: 'What is wrong with the selected code?',
      modelLabel: 'Automatic routing',
    });
    window.__clawMock.send({
      type: 'result',
      requestId,
      result: { content: 'It doubles the value instead of halving it.' },
    });
  }, REQUEST_ID);

  await expect(page.locator('#conversation')).toContainText(
    'What is wrong with the selected code?',
  );
  await expect(page.locator('#conversation')).toContainText('instead of halving it');
  await expect(page.locator('#emptyState')).toBeHidden();
});
