import { expect, test } from '@playwright/test';

import { cloudModel, localModel, sendState, type MockBridge } from './fixtures';

declare global {
  interface Window {
    __clawMock: MockBridge;
  }
}

const effect = {
  risk: 'R3',
  purpose: 'Publish the fix',
  target: 'origin/main',
  reversibility: 'Hard to undo',
  sideEffects: ['Pushes 2 commits'],
  sanitizedPreview: 'git push origin main',
};

test('the restyled approval card still shows every safety line', async ({ page }) => {
  await page.goto('/');
  await sendState(page, {
    approvalRequest: {
      id: '8d4f6eb8-5382-4d50-b005-12320b088673',
      kind: 'runtimeEffect',
      title: 'Run this command?',
      message: 'This changes the remote.',
      details: ['Folder: ClawAI'],
      effect,
    },
  });

  const card = page.locator('#approvalPanel');
  await expect(card.locator('#approvalKind')).toContainText('R3');
  await expect(card.locator('#approvalMessage')).toHaveText('This changes the remote.');
  await expect(card.locator('#approvalDetails > li')).toHaveText([
    'Folder: ClawAI',
    effect.purpose,
    effect.target,
    effect.reversibility,
    ...effect.sideEffects,
    effect.sanitizedPreview,
  ]);
  await expect(card.locator('#approvalApprove')).toBeVisible();
  await expect(card.locator('#approvalReject')).toBeFocused();
});

test('the model list searches, sets effort and opens Compare', async ({ page }) => {
  await page.goto('/');
  await sendState(page, { models: [localModel, cloudModel] });
  await page.locator('#modelSelect').focus();
  await page.keyboard.press('Enter');
  const panel = page.locator('#pickerPanel');
  await panel.locator('.picker-search').fill('sonnet');
  await expect(panel.locator('[role="option"]:visible')).toHaveCount(1);

  await panel.getByRole('button', { name: 'High', exact: true }).click();
  await expect(page.locator('#effortMode')).toHaveValue('HIGH');
  await expect(panel).toBeVisible();

  await panel.locator('.picker-link').click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('#runMode')).toHaveValue('compare');
});

test('screens for comparison with the design', async ({ page }, info) => {
  await page.setViewportSize({ width: 420, height: 760 });
  await page.goto('/');
  await sendState(page, {
    connected: false,
    backendEnvironment: 'CLOUD',
    frontendEnvironment: 'CLOUD',
  });
  await page.locator('#endpointOptions > summary').click();
  await page.screenshot({ path: info.outputPath('sign-in.png') });
  await sendState(page, { models: [localModel, cloudModel] });
  await page.locator('#modelSelect').focus();
  await page.keyboard.press('Enter');
  await page.screenshot({ path: info.outputPath('models.png') });
  await page.keyboard.press('Escape');
  await sendState(page, {
    approvalRequest: {
      id: '8d4f6eb8-5382-4d50-b005-12320b088673',
      kind: 'runtimeEffect',
      title: 'Run this command?',
      message: 'This changes the remote.',
      effect,
    },
  });
  await page.screenshot({ path: info.outputPath('approval.png') });
});
