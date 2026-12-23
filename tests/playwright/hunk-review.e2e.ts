import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';

import { expect, test } from '@playwright/test';

import { sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const reviewId = '8d4f6eb8-5382-4d50-b005-12320b088673';
const approvalRequest = {
  id: '0f0b1a52-7f43-4f0c-9c39-6f3f4c1f2d11',
  kind: 'finalDiff',
  title: 'Apply file changes',
  message: 'Review the staged changes before applying.',
};
const opened = {
  type: 'opened',
  reviewId,
  rejectedIds: [],
  summary: '2 of 2 changes kept',
  changes: [
    {
      id: '0.0',
      label: 'Line 1',
      path: 'src/<img src=x onerror=alert(1)>.ts',
      counts: '+1 -1',
      lines: [
        { sign: '-', text: 'old' },
        { sign: '+', text: '<script>alert(1)</script>' },
      ],
      truncated: false,
    },
    { id: '1.0', label: 'New file', path: 'b.ts', counts: '+0 -0', lines: [], truncated: true },
  ],
};

async function extra(page: Page, payload: unknown): Promise<void> {
  await page.evaluate((message) => {
    window.__clawMock.send({ type: 'extra', extra: 'hunk-review', payload: message });
  }, payload);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  // The fixture page serves chat.js only, so the extra's own script is run in the page.
  if (!(await page.evaluate(() => document.querySelector('#approvalPanel #hunkReview') !== null))) {
    await page.evaluate(readFileSync(join(cwd(), 'media', 'extras', 'hunk-review.js'), 'utf8'));
  }
  await sendState(page, { approvalRequest });
  await extra(page, opened);
  await extra(page, { type: 'approval', active: true });
});

test('each change is accepted or rejected inside the approval dialog', async ({ page }) => {
  const list = page.locator('#approvalPanel #hunkReviewList');
  await expect(list.locator('li')).toHaveCount(2);
  await expect(list.locator('img, script')).toHaveCount(0);

  await list.getByRole('button', { name: 'Reject' }).first().click();
  const sent = await page.evaluate(() => window.__clawMock.messages.at(-1));
  expect(sent).toEqual({
    type: 'extra',
    extra: 'hunk-review',
    payload: { type: 'decide', reviewId, changeId: '0.0', accepted: false },
  });

  const summary = '1 of 2 changes kept';
  await extra(page, { type: 'decided', reviewId, rejectedIds: ['0.0'], summary });
  await expect(page.locator('#hunkReviewSummary')).toHaveText(summary);
  await expect(list.locator('li').first()).toHaveAttribute('data-rejected', 'true');
  await expect(list.getByRole('button', { name: 'Reject' }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('the list leaves with the approval and with the review', async ({ page }) => {
  await expect(page.locator('#hunkReview')).toBeVisible();
  await extra(page, { type: 'approval', active: false });
  await expect(page.locator('#hunkReview')).toBeHidden();
  await extra(page, { type: 'approval', active: true });
  await expect(page.locator('#hunkReview')).toBeVisible();
  await extra(page, { type: 'closed' });
  await expect(page.locator('#hunkReview')).toBeHidden();
});
