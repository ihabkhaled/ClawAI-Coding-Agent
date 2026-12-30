// Behaviour of the redesigned chat panel, by keyboard. No screenshots.
import { expect, test } from '@playwright/test';

import { cloudModel, localModel, sendState, type MockBridge } from './fixtures';

import type { Locator, Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const threads = [
  { id: 'thread-old', title: 'Older conversation', updatedAt: '2026-01-02T10:00:00.000Z' },
  { id: 'thread-new', title: 'Newer conversation', updatedAt: '2026-03-04T10:00:00.000Z' },
];

const pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors.length = 0;
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/');
  await sendState(page, { models: [localModel, cloudModel], history: threads });
});

test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

function posted(page: Page): Promise<unknown[]> {
  return page.evaluate(() => window.__clawMock.messages);
}

async function send(page: Page, message: unknown): Promise<void> {
  await page.evaluate((data) => {
    window.__clawMock.send(data);
  }, message);
}

/** Presses Tab until the target holds focus; fails when the keyboard cannot get there. */
async function tabTo(page: Page, target: Locator, limit = 30): Promise<void> {
  for (let step = 0; step < limit; step += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((node) => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

async function openWithKeyboard(page: Page, control: string): Promise<void> {
  await page.locator(control).focus();
  await page.keyboard.press('Enter');
}

async function openSavedThread(page: Page): Promise<void> {
  await send(page, {
    type: 'session',
    session: { sessionId: 'session-1', subject: 'Saved thread', threadId: 'thread-new' },
  });
  await send(page, {
    type: 'historyLoaded',
    messages: [
      { id: 'message-1', role: 'USER', content: 'Create the loop file' },
      { id: 'message-2', role: 'ASSISTANT', content: 'Created app/for-loop.js' },
    ],
  });
}

test.describe('header menu', () => {
  test('reaches refresh, language and log out by keyboard and closes on Escape', async ({
    page,
  }) => {
    const toggle = page.locator('#workspaceMenuToggle');
    await openWithKeyboard(page, '#workspaceMenuToggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await tabTo(page, page.locator('#refreshModelsButton'));
    await tabTo(page, page.locator('#languageButton'));
    await page.keyboard.press('Enter');
    await tabTo(page, page.locator('#sessionButton'));
    await page.keyboard.press('Enter');
    expect(await posted(page)).toEqual(
      expect.arrayContaining([{ type: 'configureLanguage' }, { type: 'logout' }]),
    );

    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#workspaceMenu')).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test('refreshes the model list from the keyboard', async ({ page }) => {
    await openWithKeyboard(page, '#workspaceMenuToggle');
    await tabTo(page, page.locator('#refreshModelsButton'));
    await page.keyboard.press('Enter');
    expect(await posted(page)).toContainEqual({ type: 'refreshModels' });
  });

  // The model card sits in the composer's add menu, not in the header's "More actions" menu.
  test('reaches model details by keyboard through the composer add menu', async ({ page }) => {
    await openWithKeyboard(page, '#moreSettingsSummary');
    await tabTo(page, page.locator('#moreOptions > summary'));
    await page.keyboard.press('Enter');
    await tabTo(page, page.locator('#routeToggle'));
    await page.keyboard.press('Enter');
    await expect(page.locator('#routeRail')).toBeVisible();
    await expect(page.locator('#routeMode')).toBeVisible();
    await expect(page.locator('#tokenCount')).toBeVisible();
  });
});

test.describe('composer add menu', () => {
  test.beforeEach(async ({ page }) => {
    await openSavedThread(page);
    await send(page, {
      type: 'extra',
      extra: 'chat-navigation',
      payload: { type: 'bookmarks', items: [], pinned: [] },
    });
  });

  const menu = '#moreSettingsSummary';

  async function openMenu(page: Page): Promise<void> {
    await openWithKeyboard(page, menu);
    await tabTo(page, page.locator('#moreOptions > summary'));
    await page.keyboard.press('Enter');
  }

  test('opens goal mode', async ({ page }) => {
    await openMenu(page);
    await tabTo(page, page.locator('#goalToggle'));
    await page.keyboard.press('Enter');
    await expect(page.locator('#goalStatement')).toBeFocused();
    await expect(page.locator('#moreSettings')).not.toHaveAttribute('open', '');
  });

  test('opens find, and Escape returns to the add button', async ({ page }) => {
    await openMenu(page);
    await tabTo(page, page.locator('#chatNavFind'));
    await page.keyboard.press('Enter');
    await expect(page.locator('#chatNavFindInput')).toBeFocused();
    await page.keyboard.type('loop');
    await expect(page.locator('#chatNavFindCount')).toHaveText('1 of 2');
    await page.keyboard.press('Escape');
    await expect(page.locator('#chatNavFindBar')).toBeHidden();
    await expect(page.locator(menu)).toBeFocused();
  });

  test('pins the conversation', async ({ page }) => {
    await openMenu(page);
    await expect(page.locator('#chatNavPin')).toBeEnabled();
    await tabTo(page, page.locator('#chatNavPin'));
    await page.keyboard.press('Enter');
    expect(await posted(page)).toContainEqual({
      type: 'extra',
      extra: 'chat-navigation',
      payload: { type: 'pin', threadId: 'thread-new', pinned: true },
    });
  });

  test('quotes the selected answer text into the prompt', async ({ page }) => {
    await page.locator('.message-assistant .message-body').evaluate((body) => {
      document.getSelection()?.selectAllChildren(body);
    });
    await expect(page.locator('#chatNavQuote')).toBeEnabled();
    await openMenu(page);
    await tabTo(page, page.locator('#chatNavQuote'));
    await page.keyboard.press('Enter');
    await expect(page.locator('#prompt')).toHaveValue('> Created app/for-loop.js\n\n');
    await expect(page.locator('#prompt')).toBeFocused();
  });

  test('opens bookmarks, and Escape returns to the add button', async ({ page }) => {
    await openMenu(page);
    await tabTo(page, page.locator('#chatNavBookmarks'));
    await page.keyboard.press('Enter');
    await expect(page.locator('#chatNavBookmarkList')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#chatNavBookmarkList')).toBeHidden();
    await expect(page.locator(menu)).toBeFocused();
  });
});

test.describe('model and history lists', () => {
  const panel = '#pickerPanel';

  test('model list: arrows move, Escape keeps the choice, Enter picks', async ({ page }) => {
    const model = page.locator('#modelSelect');
    const before = await model.inputValue();
    await openWithKeyboard(page, '#modelSelect');
    await expect(page.locator(panel)).toBeVisible();
    await expect(model).toHaveAttribute('aria-expanded', 'true');
    const rows = page.locator(`${panel} [role="option"]:not(:disabled)`);
    const selected = page.locator(`${panel} [role="option"][aria-selected="true"]`);
    await expect(selected).toBeFocused();

    await page.keyboard.press('Home');
    await expect(rows.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(rows.last()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(rows.first()).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    await expect(page.locator(panel)).toHaveCount(0);
    await expect(model).toBeFocused();
    await expect(model).toHaveValue(before);
    await expect(model).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('End');
    const value = await page.locator(':focus').getAttribute('data-value');
    expect(value).not.toBe(before);
    await page.keyboard.press('Enter');
    await expect(page.locator(panel)).toHaveCount(0);
    await expect(model).toBeFocused();
    await expect(model).toHaveValue(value ?? '');
    expect(await posted(page)).toContainEqual({ type: 'selectModel', modelKey: value });
  });

  test('history list: newest first, Escape closes, arrows and Enter open one', async ({ page }) => {
    const history = page.locator('#historySelect');
    await openWithKeyboard(page, '#historySelect');
    const rows = page.locator(`${panel} [role="option"]`);
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Newer conversation');
    await expect(rows.first()).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.locator(panel)).toHaveCount(0);
    await expect(history).toBeFocused();

    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator(panel)).toHaveCount(0);
    await expect(history).toBeFocused();
    expect(await posted(page)).toContainEqual({ type: 'selectHistory', threadId: 'thread-old' });
  });
});

test.describe('answer footer', () => {
  const answer = '.message-assistant';

  test('copy, rewind, branch and bookmark are reachable, visible and work', async ({ page }) => {
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (text: string) => {
            window.__clawMock.messages.push({ type: 'testClipboard', text });
            return Promise.resolve();
          },
        },
      });
    });
    await openSavedThread(page);
    const action = (selector: string): Locator => page.locator(`${answer} ${selector}`);
    const copy = action('[data-action="copy"]');
    const rewind = action('[data-action="rewind"]');
    const branch = action('[data-action="branch"]');
    const bookmark = action('[data-nav-bookmark]');
    await expect(bookmark).toBeAttached();

    await page.locator(answer).focus();
    for (const button of [copy, rewind, branch, bookmark]) {
      await tabTo(page, button, 4);
      await expect(button).toHaveCSS('opacity', '1');
      await expect(button).toHaveAccessibleName(/\S/u);
      await page.keyboard.press('Enter');
    }
    const messages = await posted(page);
    expect(messages).toContainEqual({ type: 'testClipboard', text: 'Created app/for-loop.js' });
    expect(messages).toContainEqual({ type: 'rewindToMessage', messageId: 'message-2' });
    expect(messages).toContainEqual({
      type: 'extra',
      extra: 'conversation-branch',
      payload: { type: 'branch', threadId: 'thread-new', messageId: 'message-2' },
    });
    expect(messages).toContainEqual({
      type: 'extra',
      extra: 'chat-navigation',
      payload: {
        type: 'bookmark',
        threadId: 'thread-new',
        messageId: 'message-2',
        bookmarked: true,
      },
    });
  });

  test('retry on a live answer is reachable and sends the request again', async ({ page }) => {
    await page.locator('#prompt').fill('Write the loop');
    await page.keyboard.press('Control+Enter');
    await expect.poll(async () => (await posted(page)).at(-1)).toMatchObject({ type: 'agent' });
    const first = (await posted(page)).at(-1) as { requestId: string };
    await send(page, {
      type: 'result',
      requestId: first.requestId,
      result: { content: 'Done.' },
    });
    const retry = page.locator(`${answer} [data-action="retry"]`);
    await page.locator(answer).focus();
    await tabTo(page, retry, 4);
    await expect(retry).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect
      .poll(async () =>
        (await posted(page)).filter((message) => (message as { type: string }).type === 'agent'),
      )
      .toHaveLength(2);
  });
});

for (const direction of ['ltr', 'rtl']) {
  test(`empty state fits a 320x600 panel (${direction})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 600 });
    await page.evaluate((dir) => {
      document.documentElement.dir = dir;
    }, direction);
    await expect(page.locator('#emptyState')).toBeVisible();

    for (const selector of [
      '#workspaceMenuToggle',
      '#emptyState .empty-logo',
      '#emptyState h1',
      '#emptyState p',
      '#prompt',
      '#moreSettingsSummary',
      '#modelSelect',
      '#sendButton',
      '.shell > .copyright-line, #authenticatedUi ~ .copyright-line',
    ]) {
      await expect(page.locator(selector).first(), selector).toBeInViewport({ ratio: 1 });
    }

    const overflow = await page.evaluate(() => {
      const workbench = document.querySelector('.workbench');
      return {
        page: document.documentElement.scrollWidth - window.innerWidth,
        pageHeight: document.documentElement.scrollHeight - window.innerHeight,
        width: (workbench?.scrollWidth ?? 0) - (workbench?.clientWidth ?? 0),
        height:
          (document.querySelector('#emptyState')?.scrollHeight ?? 0) -
          (document.querySelector('#emptyState')?.clientHeight ?? 0),
      };
    });
    expect(overflow.page).toBeLessThanOrEqual(0);
    expect(overflow.pageHeight).toBeLessThanOrEqual(0);
    expect(overflow.width).toBeLessThanOrEqual(0);
    expect(overflow.height).toBeLessThanOrEqual(0);
  });
}
