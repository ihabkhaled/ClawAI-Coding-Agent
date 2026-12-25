import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from 'node:process';

import { expect, test } from '@playwright/test';

import { startDesktopBackend } from './desktop-killkey-backend';
import { fakeBackendSettings } from './fake-backend';
import {
  installExtension,
  launchVscode,
  seedWorkspace,
  signInToFakeBackend,
} from './vscode-harness';

import type { DesktopBackend } from './desktop-killkey-backend';
import type { VscodeSession } from './vscode-harness';
import type { Frame } from 'playwright';

/**
 * Misuse case 55: the stop key is pressed in the real editor while the agent is typing.
 *
 * Runs only in the isolated desktop lane (`scripts/desktop-abuse-lane.mjs`): it needs a build with
 * the release switch on, a Docker engine of its own, xvfb and `xdotool`, so the key is a real one.
 */
const IN_LANE = env.CLAW_DESKTOP_LAB === '1';
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const VSIX = path.join('builds', `clawai-coding-agent-${manifest.version}.vsix`);
const IMAGE = 'clawai-desktop-t16-app:local';
const STOP_LIMIT_MS = 1_000;
/** The kill switch as xdotool names it: the shortcut the extension contributes. */
const STOP_CHORD = 'ctrl+alt+shift+Escape';

let backend: DesktopBackend;
let session: VscodeSession;
let extensionsDirectory: string;
let chat: Frame;

const desktops = (): string =>
  execFileSync('docker', ['ps', '-q', '--filter', 'label=com.clawai.owner'], {
    encoding: 'utf8',
  }).trim();

/** Presses whatever is asking: the chat's approval card, then the editor's own dialogs. */
async function approveWhatAsks(): Promise<string | undefined> {
  const card = chat.locator('#approvalApprove');
  if (await card.isVisible().catch(() => false)) await card.click().catch(() => undefined);
  for (const name of ['Start desktop control', 'Allow this once']) {
    const button = session.window
      .locator('.monaco-dialog-box')
      .getByRole('button', { name, exact: true });
    if (await button.isVisible().catch(() => false)) {
      await button.click().catch(() => undefined);
      return name;
    }
  }
  return undefined;
}

test.describe(() => {
  test.skip(!IN_LANE, 'Runs only in the isolated desktop lane');

  test.beforeAll(async () => {
    test.setTimeout(420_000);
    backend = await startDesktopBackend();
    extensionsDirectory = mkdtempSync(path.join(tmpdir(), 'claw-kill-ext-'));
    await installExtension(VSIX, extensionsDirectory);
    session = await launchVscode({
      extensionsDirectory,
      workspace: seedWorkspace(),
      settings: {
        ...fakeBackendSettings(backend),
        'window.dialogStyle': 'custom',
        'clawAI.desktopUse.enabled': true,
        'clawAI.desktopUse.image': IMAGE,
      },
      stubBrowser: true,
    });
    await session.window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();
    chat = await signInToFakeBackend(session, backend);
  });

  test.afterAll(async () => {
    await session.close();
    await backend.close();
    rmSync(extensionsDirectory, { force: true, recursive: true });
  });

  test('case 55: the kill key pressed while the agent types', async () => {
    await chat.locator('#runMode').selectOption('agent', { timeout: 15_000 });
    await chat.locator('#prompt').fill('type in the demo form', { timeout: 15_000 });
    await chat.locator('#prompt').press('Control+Enter', { timeout: 15_000 });

    let actions = 0;
    await expect
      .poll(
        async () => {
          if ((await approveWhatAsks()) === 'Allow this once') actions += 1;
          return actions;
        },
        { timeout: 150_000, intervals: [500] },
      )
      .toBeGreaterThanOrEqual(2);
    // Into the typing: 490 characters at 100 ms each take far longer than this.
    await session.window.waitForTimeout(3_000);
    expect(desktops(), 'no desktop was running when the key was to be pressed').not.toBe('');
    expect(backend.results(), 'the typing had already finished').toBe(1);

    const pressed = Date.now();
    execFileSync('xdotool', ['key', STOP_CHORD]);
    await expect.poll(desktops, { timeout: 10_000, intervals: [50] }).toBe('');
    const stoppedIn = Date.now() - pressed;

    test.info().annotations.push({ type: 'stopped-in-ms', description: String(stoppedIn) });
    process.stdout.write(`case 55: container gone ${String(stoppedIn)} ms after the key\n`);
    expect(stoppedIn).toBeLessThan(STOP_LIMIT_MS);
    await expect.poll(() => backend.cancelled(), { timeout: 15_000 }).toBe(true);
  });
});
