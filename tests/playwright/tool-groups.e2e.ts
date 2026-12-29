import { expect, test } from '@playwright/test';

import { sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const HOSTILE = '<img src=x onerror=alert(1)>';
const issues: string[] = [];

test.beforeEach(async ({ page }) => {
  issues.length = 0;
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') issues.push(message.text());
  });
  await page.clock.install();
  await page.goto('/');
  await sendState(page);
});

test.afterEach(() => {
  expect(issues).toEqual([]);
});

async function start(page: Page): Promise<string> {
  await page.locator('#prompt').fill('Fix the health check');
  await page.locator('#composer').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });
  const sent = await page.evaluate(() => window.__clawMock.messages.at(-1));
  return (sent as { requestId: string }).requestId;
}

async function emit(page: Page, requestId: string, event: object): Promise<void> {
  await page.evaluate(
    (message) => {
      window.__clawMock.send(message);
    },
    { type: 'streamEvent', requestId, event },
  );
}

function row(callId: string, group: string, state: string, patch: object = {}): object {
  return {
    type: 'TOOL_ROW',
    callId,
    group,
    verb: 'Ran',
    subject: callId,
    title: callId,
    state,
    meta: '',
    reason: '',
    ...patch,
  };
}

test('folds finished rows under one header that opens by keyboard', async ({ page }) => {
  const requestId = await start(page);
  await emit(page, requestId, row('one', 'read', 'done'));
  await emit(page, requestId, row('two', 'read', 'done'));
  await emit(page, requestId, row('three', 'search', 'done'));
  await emit(page, requestId, { type: 'TOOL_NOTE', turnId: 't', text: 'Found it.' });

  const summary = page.locator('.tool-group summary');
  await expect(summary).toHaveText(/Explored\s*2 files, 1 search/u);
  await expect(page.locator('.tool-row').first()).toBeHidden();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.tool-row').first()).toBeVisible();
});

test('unfolds output and a diff as plain text, failures open', async ({ page }) => {
  const requestId = await start(page);
  await emit(page, requestId, row('test', 'run', 'running'));
  await emit(page, requestId, {
    type: 'TOOL_DETAIL',
    callId: 'test',
    output: HOSTILE,
    truncated: true,
  });
  await expect(page.locator('.tool-detail')).toBeHidden();
  await emit(page, requestId, row('test', 'run', 'failed'));
  await expect(page.locator('.tool-detail-text')).toHaveText(HOSTILE);
  await expect(page.locator('.tool-detail img')).toHaveCount(0);

  await emit(page, requestId, row('edit', 'edit', 'done'));
  await emit(page, requestId, {
    type: 'TOOL_DETAIL',
    callId: 'edit',
    added: 1,
    removed: 1,
    lines: [
      { sign: '-', text: 'old' },
      { sign: '+', text: HOSTILE },
    ],
    truncated: false,
  });
  const edit = page.locator('.tool-row[data-call-id="edit"]');
  await expect(edit.locator('.tool-counts')).toHaveText('+1 −1');
  await expect(edit.locator('.tool-detail')).toBeHidden();
  await edit.getByRole('button', { name: 'Show changes' }).click();
  await expect(edit.locator('.tool-diff-line')).toHaveText(['- old\n', `+ ${HOSTILE}\n`]);
});

test('counts the seconds of a working run and removes the line at the end', async ({ page }) => {
  const requestId = await start(page);
  await emit(page, requestId, { type: 'TOOL_LIVE' });
  const live = page.locator('.tool-live');
  await expect(live).toContainText('Working… 0s');
  await page.clock.runFor(31_000);
  await expect(live).toContainText('Working… 31s');
  await page.clock.runFor(20_000);
  await expect(live).toContainText('No update for');

  await page.evaluate((id) => {
    window.__clawMock.send({ type: 'result', requestId: id, result: { content: 'Done.' } });
  }, requestId);
  await expect(live).toHaveCount(0);
});

for (const direction of ['ltr', 'rtl']) {
  test(`fits 320 px ${direction} with a long output open`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate((dir) => {
      document.documentElement.dir = dir;
    }, direction);
    const requestId = await start(page);
    await emit(page, requestId, row('a'.repeat(200), 'run', 'failed'));
    await emit(page, requestId, {
      type: 'TOOL_DETAIL',
      callId: 'a'.repeat(200),
      output: 'x'.repeat(2000),
      truncated: false,
    });

    const list = page.locator(`.timeline-item[data-request-id="${requestId}"] .request-activity`);
    await expect(list.locator('.tool-detail')).toBeVisible();
    expect(await list.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
      0,
    );
  });
}
