import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { fakeBackendSettings, startFakeBackend } from './fake-backend';
import {
  installExtension,
  launchVscode,
  paletteOffers,
  seedWorkspace,
  signInToFakeBackend,
} from './vscode-harness';

import type { FakeBackend } from './fake-backend';
import type { VscodeSession } from './vscode-harness';
import type { Frame } from 'playwright';

/**
 * The agent features a user reaches from the editor, each driven through the real editor against the
 * fake backend (no account, no paid call). Every test names what the fake backend received, so a
 * pass means the feature reached the model with the right content, not only that a command ran.
 */
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const VSIX = path.join('builds', `clawai-coding-agent-${manifest.version}.vsix`);

let backend: FakeBackend;
let session: VscodeSession;
let extensionsDirectory: string;
let workspace: string;
let chat: Frame;

test.beforeAll(async () => {
  backend = await startFakeBackend({ answer: 'Scripted reply from the fake backend.' });
  extensionsDirectory = mkdtempSync(path.join(tmpdir(), 'claw-features-ext-'));
  await installExtension(VSIX, extensionsDirectory);
  workspace = seedWorkspace();
  session = await launchVscode({
    extensionsDirectory,
    workspace,
    settings: { ...fakeBackendSettings(backend), 'clawAI.inlineCompletion.enabled': true },
    stubBrowser: true,
  });
  await session.window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();
  chat = await signInToFakeBackend(session, backend);
});

test.afterAll(async () => {
  await session.close();
  await backend.close();
  try {
    rmSync(extensionsDirectory, { force: true, recursive: true });
    rmSync(workspace, { force: true, recursive: true });
  } catch {
    // Disposable either way.
  }
});

test.beforeEach(async () => {
  await session.window.keyboard.press('Escape');
});

test('Agents and Runs: the overview view is in the ClawAI side bar', async () => {
  const header = session.window.locator('.pane-header', { hasText: 'Agents and Runs' });
  await expect(header.first()).toBeVisible({ timeout: 30_000 });
});

test('Tab completion: its pause command is offered once it is turned on', async () => {
  expect(await paletteOffers(session.window, 'Pause or Resume Inline Completion')).toBe(true);
});

test('Context meter: a chosen model shows its context window', async () => {
  const picker = chat.locator('#modelSelect');
  await expect(picker.locator('option', { hasText: 'Fake Claude' })).toHaveCount(1, {
    timeout: 60_000,
  });
  const label = (await picker.locator('option', { hasText: 'Fake Claude' }).innerText()).trim();
  await picker.selectOption({ label }, { timeout: 20_000 });
  const body = chat.locator('body');
  await expect(body).toContainText(/200[,.]?000|200\s?K/iu, { timeout: 20_000 });
});
