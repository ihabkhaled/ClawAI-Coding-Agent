import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import {
  CONTRIBUTED_CONTAINER_PREFIX,
  SIDE_BAR_CONTAINER_IDS,
} from '../../src/core/panel-placement.constants';

import { installExtension, launchVscode, seedWorkspace } from './vscode-harness';

import type { VscodeSession } from './vscode-harness';
import type { Locator, Page } from 'playwright';

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const VSIX = path.join('builds', `clawai-coding-agent-${manifest.version}.vsix`);

let session: VscodeSession;
let window: Page;
let extensionsDirectory: string;

/** The ClawAI chat's own pane header in the Primary Side Bar. */
function chatInPrimary(): Locator {
  return window.locator('.part.sidebar .pane-header .title').filter({ hasText: /^Chat$/u });
}

/**
 * The ClawAI container shown in the Secondary Side Bar, found by its own id.
 *
 * Not by its tab: a narrow bar tucks the tab under "Additional Views" although the
 * chat is on screen. Not by the word "Chat" either: newer editors open their own
 * "Chat" view there by default.
 */
function clawInSecondary(): Locator {
  return window.locator(
    `.part.auxiliarybar [id="${CONTRIBUTED_CONTAINER_PREFIX}${SIDE_BAR_CONTAINER_IDS.secondary}"]`,
  );
}

/**
 * Runs a palette command, pressing Enter only once the palette lists it first.
 *
 * The harness helper presses Enter after a fixed pause, which was not reliable
 * here: around a move the palette could close again or not list the command yet.
 * So opening and filtering are retried until the row is really first, and the
 * editor is given a moment afterwards: a moved chat webview takes the keyboard
 * late, which closes a palette opened straight away. The row is not clicked,
 * because a click waits for animation frames a minimized window barely produces.
 */
async function runWhenListed(title: string): Promise<void> {
  const input = window.locator('.quick-input-widget input');
  const firstRow = window.locator('.quick-input-list .monaco-list-row').first();
  await expect(async () => {
    await window.keyboard.press('Escape');
    await window.keyboard.press('Control+Shift+P');
    await input.fill(`>${title}`, { timeout: 3_000 });
    await expect(firstRow).toContainText(title, { timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  await window.keyboard.press('Enter');
  await window.waitForTimeout(4_000);
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  extensionsDirectory = mkdtempSync(path.join(tmpdir(), 'claw-side-bar-ext-'));
  await installExtension(VSIX, extensionsDirectory);
  session = await launchVscode({ extensionsDirectory, workspace: seedWorkspace() });
  window = session.window;
  await window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();
  // A tree row is only there once the extension has activated.
  await expect(
    window
      .locator('.part.sidebar .pane')
      .filter({ has: window.locator('.pane-header', { hasText: 'Getting Started' }) })
      .locator('.monaco-list-row')
      .first(),
  ).toBeVisible({ timeout: 90_000 });
});

test.afterAll(async () => {
  await session.close();
  try {
    rmSync(extensionsDirectory, { force: true, recursive: true });
  } catch {
    // A leftover temporary directory is not a test failure.
  }
});

/**
 * Where the chat view really is, in a running editor.
 *
 * A unit test can prove the command asks VS Code for the right container. Only a
 * real editor proves the container exists under that name and that the view
 * lands in it: `vscode.moveViews` ignores an unknown destination without an
 * error, so a renamed contribution point would otherwise fail silently.
 */
test.describe('the chat view moves between the side bars in real VS Code', () => {
  test('starts in the Primary Side Bar, as it always has', async () => {
    await expect(chatInPrimary()).toHaveCount(1);
    await expect(clawInSecondary()).toHaveCount(0);
  });

  test('moves into the Secondary Side Bar from the palette', async () => {
    // The webview can take the keyboard between the listing and Enter, and then nothing
    // runs. Moving twice changes nothing, so the command is repeated until it moved.
    await expect(async () => {
      if ((await clawInSecondary().count()) === 0) {
        await runWhenListed('ClawAI: Move Chat to Secondary Side Bar');
      }
      await expect(clawInSecondary().first()).toBeVisible({ timeout: 15_000 });
    }).toPass({ timeout: 100_000 });

    await expect(chatInPrimary()).toHaveCount(0);
  });

  test('moves back into the Primary Side Bar from the palette', async () => {
    await runWhenListed('ClawAI: Move Chat to Primary Side Bar');

    await expect(chatInPrimary()).toHaveCount(1, { timeout: 30_000 });
    await expect(clawInSecondary()).toHaveCount(0);
  });

  // Last on purpose: after a reload in a minimized window the palette stayed open
  // after Enter and the command never ran, so nothing is typed after the reload.
  test('stays in the Secondary Side Bar when the window reloads', async () => {
    await runWhenListed('ClawAI: Move Chat to Secondary Side Bar');
    await expect(clawInSecondary().first()).toBeVisible({ timeout: 30_000 });

    await runWhenListed('Developer: Reload Window');
    window = await session.reacquire();

    await expect(clawInSecondary().first()).toBeVisible({ timeout: 90_000 });
    await expect(chatInPrimary()).toHaveCount(0);
  });
});
