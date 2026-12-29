import { expect, test } from '@playwright/test';

import { sendState } from './fixtures';

const rows = [
  { label: 'Tokens today', value: '1,200 of 20,000' },
  { label: 'Tokens this week', value: '5,000 of 60,000' },
  { label: 'Tokens this month', value: '9,000, no limit' },
  { label: 'Connector credit', value: '$2.20 left; $0.30 of $2.00 used this month' },
  { label: 'Free requests', value: '3 of 10 used' },
];

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('shows the account usage rows in the route panel and replaces them on refresh', async ({
  page,
}) => {
  await sendState(page, { accountUsage: rows });
  await page.locator('#moreSettingsSummary').click();
  await page.locator('#routeToggle').click();

  const lines = page.locator('#routeRail [data-usage-row]');
  await expect(lines).toHaveCount(5);
  await expect(lines.nth(3)).toContainText('Connector credit');
  await expect(lines.nth(3)).toContainText('$2.20 left');

  await sendState(page, { accountUsage: rows.slice(0, 3) });
  await expect(lines).toHaveCount(3);
});

test('writes a server-supplied value as text, never as markup', async ({ page }) => {
  await sendState(page, {
    accountUsage: [{ label: 'Tokens today', value: '<img src=x onerror="window.pwned=1">' }],
  });
  await page.locator('#moreSettingsSummary').click();
  await page.locator('#routeToggle').click();

  await expect(page.locator('#routeRail [data-usage-row]')).toContainText('<img src=x');
  await expect(page.locator('#routeRail [data-usage-row] img')).toHaveCount(0);
});

test('adds nothing before the first account refresh', async ({ page }) => {
  await sendState(page, {});
  await page.locator('#moreSettingsSummary').click();
  await page.locator('#routeToggle').click();

  await expect(page.locator('#routeRail [data-usage-row]')).toHaveCount(0);
});
