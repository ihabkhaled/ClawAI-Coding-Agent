import { expect, test } from '@playwright/test';

import { cloudModel, localModel, sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

function posted(page: Page) {
  return page.evaluate(() => window.__clawMock.messages);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await sendState(page);
});

test.describe('permission mode', () => {
  test('lists the modes and sends the one picked', async ({ page }) => {
    await expect(page.locator('#modeButton')).toHaveText('Manual');
    await page.locator('#modeButton').click();
    await expect(page.locator('#modeMenu')).toBeVisible();
    await page.locator('.mode-option[data-mode="AUTO_EDIT"]').click();
    await expect(page.locator('#modeMenu')).toBeHidden();
    await expect(page.locator('#modeButton')).toHaveText('Accept edits');
    expect(await posted(page)).toContainEqual({ type: 'selectPermissionMode', mode: 'AUTO_EDIT' });
  });

  test('cycles with Shift+Tab without ever reaching Auto or Bypass', async ({ page }) => {
    await page.locator('#prompt').focus();
    for (const expected of ['Accept edits', 'Plan']) {
      await page.keyboard.press('Shift+Tab');
      await expect(page.locator('#modeButton')).toHaveText(expected);
      await expect(page.locator('#prompt')).toBeFocused();
    }
    await sendState(page, { agentMode: 'PLAN', permissionMode: 'AUTO_EDIT' });
    await page.keyboard.press('Shift+Tab');
    expect(await posted(page)).toContainEqual({
      type: 'selectPermissionMode',
      mode: 'ASK',
      leavePlan: true,
    });
    await sendState(page, { permissionMode: 'ASK' });
    await expect(page.locator('#modeButton')).toHaveText('Manual');
    const messages = JSON.stringify(await posted(page));
    expect(messages).not.toContain('AUTONOMOUS_SCOPED');
    expect(messages).not.toContain('BYPASS_PERMISSIONS');
  });

  test('leaves Strict alone so tabbing backwards cannot loosen it', async ({ page }) => {
    await sendState(page, { permissionMode: 'ENTERPRISE_LOCKED' });
    await page.locator('#prompt').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#prompt')).not.toBeFocused();
    await expect(page.locator('#modeButton')).toHaveText('Strict');
  });

  test('asks to leave Plan together with the mode picked', async ({ page }) => {
    await sendState(page, { agentMode: 'PLAN' });
    await expect(page.locator('#modeButton')).toHaveText('Plan');
    await page.locator('#modeButton').click();
    await page.locator('.mode-option[data-mode="AUTONOMOUS_SCOPED"]').click();
    expect(await posted(page)).toContainEqual({
      type: 'selectPermissionMode',
      mode: 'AUTONOMOUS_SCOPED',
      leavePlan: true,
    });
    // Nothing changes on screen until the host says the mode took effect.
    await expect(page.locator('#modeButton')).toHaveText('Plan');
  });

  test('turns Bypass off when Plan is picked over it', async ({ page }) => {
    await sendState(page, { permissionMode: 'BYPASS_PERMISSIONS' });
    await page.locator('#modeButton').click();
    await page.locator('.mode-option[data-mode="PLAN"]').click();
    const messages = await posted(page);
    expect(messages).toContainEqual({ type: 'selectPermissionMode', mode: 'ASK' });
    expect(messages).toContainEqual({ type: 'selectAgentMode', mode: 'PLAN' });
  });
});

test.describe('dictate and the add menu', () => {
  test('keeps dictation outside the add menu', async ({ page }) => {
    await expect(page.locator('#voiceButton')).toBeVisible();
    await expect(page.locator('#moreSettings #voiceButton')).toHaveCount(0);
  });

  test('opens short, with the rest behind More options', async ({ page }) => {
    await page.locator('#moreSettingsSummary').click();
    await expect(page.locator('#attachmentButton')).toBeVisible();
    await expect(page.locator('#mentionButton')).toBeVisible();
    await expect(page.locator('#researchMode')).toBeVisible();
    await expect(page.locator('#themeMode')).toBeHidden();
    await page.locator('#moreOptions > summary').click();
    await expect(page.locator('#themeMode')).toBeVisible();
  });

  test('mentions a file from the menu', async ({ page }) => {
    await page.locator('#prompt').fill('read');
    await page.locator('#moreSettingsSummary').click();
    await page.locator('#mentionButton').click();
    await expect(page.locator('#prompt')).toHaveValue('read @');
    await expect(page.locator('#prompt')).toBeFocused();
  });

  test('draws the add menu over a waiting approval card', async ({ page }) => {
    await sendState(page, {
      approvalRequest: {
        id: '8d4f6eb8-5382-4d50-b005-12320b088673',
        kind: 'finalDiff',
        title: 'Apply file changes',
        message: 'Review the staged changes before applying.',
        details: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'],
      },
    });
    await page.locator('#moreSettingsSummary').click();
    const covered = await page.evaluate(() => {
      const menu = document.querySelector('.secondary-controls');
      const box = menu?.getBoundingClientRect();
      if (menu === null || box === undefined) return true;
      return [0.1, 0.5, 0.9].some(
        (share) =>
          !menu.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height * share),
          ),
      );
    });
    expect(covered).toBe(false);
  });
});

test.describe('context ring', () => {
  test('shows the share used and opens the breakdown', async ({ page }) => {
    await expect(page.locator('#contextRing')).toBeHidden();
    // The meter measures once after the first state and hides itself; let that pass first.
    await page.waitForTimeout(1_000);
    // The reading the host sends is covered by the context meter tests; this checks the mirror.
    await page.evaluate(() => {
      const meter = document.querySelector<HTMLElement>('#contextMeter');
      const bar = document.querySelector<HTMLElement>('#contextMeterBar');
      if (meter === null || bar === null) throw new Error('context meter is missing');
      bar.setAttribute('aria-valuemax', '200000');
      bar.setAttribute('aria-valuenow', '68000');
      bar.hidden = false;
      document.querySelector('#composerContext')?.append(meter);
      meter.hidden = false;
    });
    await expect(page.locator('#contextRingValue')).toHaveText('34%');
    await page.locator('#contextRing').click();
    await expect(page.locator('#contextPanel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#contextPanel')).toBeHidden();
  });
});

test.describe('running count', () => {
  const run = (id: string, key: string) => ({
    id,
    concurrencyKey: key,
    modelLabel: 'Claude Sonnet',
    prompt: `task ${key}`,
    startedAt: Date.now(),
  });

  test('counts the running runs and stops the one asked', async ({ page }) => {
    await expect(page.locator('#agentsToggle')).toHaveText('No agents running');
    const second = '8d4f6eb8-5382-4d50-b005-12320b088673';
    await sendState(page, {
      generationQueue: {
        active: [run('add71d2e-9f96-476b-aeb4-5d570ea670ce', 'a'), run(second, 'b')],
        capacity: 2,
        pending: [],
      },
    });
    await expect(page.locator('#agentsToggle')).toHaveText('2 agents running');
    await page.locator('#agentsToggle').click();
    await expect(page.locator('#agentsPanel .agent-row')).toHaveCount(2);
    await page.locator('#agentsPanel .agent-row').nth(1).getByRole('button').click();
    expect(await posted(page)).toContainEqual({ type: 'cancel', requestId: second });
  });
});

test.describe('model changed line', () => {
  test('says nothing in an empty chat', async ({ page }) => {
    await page.locator('#modelSelect').selectOption(localModel.key);
    await expect(page.locator('.model-change')).toHaveCount(0);
  });

  test('keeps one line between turns, naming the last pick', async ({ page }) => {
    await sendState(page, { models: [localModel, cloudModel] });
    await page.locator('#prompt').fill('hello');
    await page.locator('#prompt').press('Control+Enter');
    await page.locator('#modelSelect').selectOption(localModel.key);
    await page.locator('#modelSelect').selectOption(cloudModel.key);
    await expect(page.locator('.model-change')).toHaveCount(1);
    await expect(page.locator('.model-change')).toHaveText(
      `Model is now ${cloudModel.displayName}`,
    );
  });
});

test('a suggestion fills the message box and sends nothing', async ({ page }) => {
  await page.goto('/');
  await sendState(page);
  await page.getByRole('button', { name: 'Find and fix a failing test' }).click();
  await expect(page.locator('#prompt')).toHaveValue('Find and fix a failing test');
  await expect(page.locator('#prompt')).toBeFocused();
  const sent = await page.evaluate(() => JSON.stringify(window.__clawMock.messages));
  expect(sent).not.toContain('"type":"agent"');
});

test('the agents list keeps finished runs and links to Agents and Runs', async ({ page }) => {
  await page.goto('/');
  await sendState(page);
  await page.evaluate(() => {
    const row = document.createElement('li');
    row.dataset.requestId = 'run-1';
    row.innerHTML = '<span class="run-model">test-runner</span>';
    document.querySelector('#activeRunList')?.append(row);
  });
  await expect(page.locator('#agentsToggle')).toHaveText('1 agent running');
  await page.evaluate(() => document.querySelector('#activeRunList')?.replaceChildren());
  await page.locator('#agentsToggle').click();
  await expect(page.locator('#agentsPanel')).toContainText('Done');
  await expect(page.locator('#agentsPanel')).toContainText('test-runner');
  await page.getByRole('button', { name: 'Open Agents and Runs' }).click();
  await expect(page.locator('#agentsPanel')).toBeHidden();
});

test('a header menu page shows what the host sends, as text, and runs by number', async ({
  page,
}) => {
  await page.goto('/');
  await sendState(page);
  await page.locator('#workspaceMenuToggle').click();
  await page.locator('[data-page="history"]').click();
  await expect(page.locator('#workspaceMenuToggle')).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => {
    window.postMessage(
      {
        type: 'extra',
        extra: 'panel-pages',
        payload: {
          id: 'history',
          title: 'History',
          search: 'Search chats',
          sections: [{ heading: 'Today', rows: [{ title: '<b>Fix it</b>', open: 0 }] }],
        },
      },
      '*',
    );
  });
  const pageView = page.locator('#panelPage');
  await expect(pageView).toContainText('<b>Fix it</b>');
  await expect(pageView.locator('b')).toHaveCount(0);
  await page.locator('#panelPageSearch').fill('nothing like it');
  await expect(pageView.locator('.page-row')).toBeHidden();
  await page.locator('#panelPageSearch').fill('');
  await pageView.getByRole('button', { name: '<b>Fix it</b>' }).click();
  await expect(pageView).toBeHidden();
  const sent = await page.evaluate(() => JSON.stringify(window.__clawMock.messages));
  expect(sent).toContain('"payload":{"kind":"act","action":0}');
});
