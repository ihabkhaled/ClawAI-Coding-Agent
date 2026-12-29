import { expect, test } from '@playwright/test';

import { sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const HOSTILE = '<img src=x onerror=alert(1)>';
const LONG = 'a-very-long-file-name-that-cannot-fit-'.repeat(6);
const issues: string[] = [];

test.beforeEach(async ({ page }) => {
  issues.length = 0;
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') issues.push(message.text());
  });
  await page.goto('/');
  await sendState(page);
});

test.afterEach(() => {
  expect(issues).toEqual([]);
});

async function start(page: Page): Promise<string> {
  await page.locator('#prompt').fill('Read the project');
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
    {
      type: 'streamEvent',
      requestId,
      event,
    },
  );
}

function toolRow(callId: string, state: string, patch: object = {}): object {
  return {
    type: 'TOOL_ROW',
    callId,
    group: 'read',
    verb: state === 'running' ? 'Reading' : 'Read',
    subject: `${callId}.ts`,
    title: `src/${callId}.ts`,
    state,
    meta: '',
    reason: '',
    ...patch,
  };
}

function note(turnId: string, text: string): object {
  return { type: 'TOOL_NOTE', turnId, text };
}

test('updates one row in place and keeps narration between the rows', async ({ page }) => {
  const requestId = await start(page);
  await emit(page, requestId, note('turn-1', 'I will read the entry point first.'));
  await emit(page, requestId, toolRow('one', 'running'));
  await emit(page, requestId, toolRow('one', 'done'));
  await emit(page, requestId, note('turn-2', HOSTILE));
  await emit(page, requestId, toolRow('two', 'running'));

  const items = page.locator(
    `.timeline-item[data-request-id="${requestId}"] .request-activity .tool-note, ` +
      `.timeline-item[data-request-id="${requestId}"] .request-activity .tool-row`,
  );
  await expect(items).toHaveText([
    'I will read the entry point first.',
    /^Readone\.ts/u,
    HOSTILE,
    /^Readingtwo\.ts/u,
  ]);
  await expect(items.locator('img')).toHaveCount(0);
  await expect(page.locator('#runtimeTimeline')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Summary');
});

test('ends every spinner on an error', async ({ page }) => {
  const requestId = await start(page);
  await emit(page, requestId, toolRow('one', 'running'));
  await emit(page, requestId, toolRow('two', 'waiting'));
  await page.evaluate((id) => {
    window.__clawMock.send({ type: 'error', requestId: id, message: 'Stopped' });
  }, requestId);

  await expect(page.locator('.tool-row[data-state="stopped"]')).toHaveCount(2);
});

for (const direction of ['ltr', 'rtl']) {
  test(`fits 320 px ${direction} with forced colors`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate((dir) => {
      document.documentElement.dir = dir;
    }, direction);
    const requestId = await start(page);
    await emit(page, requestId, note('turn-1', LONG));
    await emit(
      page,
      requestId,
      toolRow('one', 'failed', { subject: LONG, meta: 'exit 1', reason: 'Denied' }),
    );

    const list = page.locator(`.timeline-item[data-request-id="${requestId}"] .request-activity`);
    await expect(list.locator('.tool-note, .tool-row')).toHaveCount(2);
    await expect(list.locator('.tool-row')).toContainText('Denied');
    expect(await list.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
      0,
    );
  });
}

for (const scrolledUp of [false, true]) {
  const name = scrolledUp
    ? 'does not pull back a reader who scrolled up'
    : 'scrolls to the finished answer';
  test(name, async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 900 });
    const requestId = await start(page);
    for (let index = 0; index < 30; index += 1) {
      // A note between calls keeps each one out of a folding group, so the card stays tall.
      await emit(page, requestId, note(`turn-${String(index)}`, 'Reading the next file.'));
      await emit(page, requestId, toolRow(`file-${String(index)}`, 'done'));
    }
    const workbench = page.locator('.workbench');
    await expect
      .poll(() =>
        workbench.evaluate((node) => node.scrollHeight - node.scrollTop - node.clientHeight),
      )
      .toBeLessThan(200);
    if (scrolledUp) {
      await workbench.hover();
      await page.mouse.wheel(0, -4000);
      await expect.poll(() => workbench.evaluate((node) => node.scrollTop)).toBe(0);
    }
    await page.evaluate((id) => {
      window.__clawMock.send({
        type: 'result',
        requestId: id,
        result: { content: 'The final answer.' },
      });
    }, requestId);

    const answer = page.locator(`.message-assistant[data-request-id="${requestId}"] .message-body`);
    await expect(answer).toHaveText('The final answer.');
    if (scrolledUp) await expect(answer).not.toBeInViewport();
    else await expect(answer).toBeInViewport();
  });
}

test('draws a failed row in the error colour', async ({ page }) => {
  const requestId = await start(page);
  await emit(page, requestId, toolRow('one', 'failed', { reason: 'Denied' }));

  await expect(page.locator('.tool-row')).toHaveCSS('color', 'rgb(244, 135, 113)');
});
