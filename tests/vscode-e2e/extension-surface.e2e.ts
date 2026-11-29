import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { installExtension, launchVscode, paletteOffers, seedWorkspace } from './vscode-harness';

import type { VscodeSession } from './vscode-harness';

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
  version: string;
  contributes: { commands: { command: string; title: string }[] };
};
const VSIX = path.join('builds', `clawai-coding-agent-${manifest.version}.vsix`);
const titles = JSON.parse(readFileSync('package.nls.json', 'utf8')) as Record<string, string>;

/** The user-visible label for a command, resolved the way VS Code resolves it. */
function labelFor(command: string): string {
  const entry = manifest.contributes.commands.find((candidate) => candidate.command === command);
  const key = (entry?.title ?? '').replace(/^%|%$/gu, '');
  return titles[key] ?? key;
}

let session: VscodeSession;
let extensionsDirectory: string;

/** Shows the extension's views. Clicking the icon of an open container closes it. */
async function openContainer(): Promise<void> {
  if (await session.window.locator('.sidebar .pane-header').first().isVisible()) return;
  await session.window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();
}

test.beforeAll(async () => {
  extensionsDirectory = mkdtempSync(path.join(tmpdir(), 'claw-e2e-ext-'));
  await installExtension(VSIX, extensionsDirectory);
  session = await launchVscode({ extensionsDirectory, workspace: seedWorkspace() });
});

test.afterAll(async () => {
  await session.close();
  // Best effort: the editor may still hold a handle, and a leftover temporary
  // directory is not a test failure.
  try {
    rmSync(extensionsDirectory, { force: true, recursive: true });
  } catch {
    // Nothing to do.
  }
});

/**
 * What the installed extension actually does inside a running editor.
 *
 * The fixture lane proves the webview markup behaves. Nothing before this proved
 * the editor loads the extension, registers what it advertises, or renders its
 * views — and those are the failures a user meets first.
 */
test.describe('installed extension inside real VS Code', () => {
  test('the window opens with the workbench loaded', async () => {
    await expect(session.window.locator('.monaco-workbench')).toBeVisible({ timeout: 120_000 });
  });

  test('the activity bar shows the extension container', async () => {
    const container = session.window.locator('.activitybar [aria-label*="ClawAI" i]').first();

    await expect(container).toBeVisible({ timeout: 60_000 });
  });

  test('opening the container reveals the extension views', async () => {
    await session.window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();

    await expect(session.window.locator('.sidebar .pane-header').first()).toBeVisible({
      timeout: 60_000,
    });
  });

  test('every advertised view renders its pane', async () => {
    const panes = session.window.locator('.sidebar .pane-header');
    await openContainer();
    // One pane per contributed view. A provider that never registers leaves a
    // pane missing entirely, which is the failure this catches.
    const expected = [
      'Chat',
      'Getting Started',
      'Model & Route',
      'Context',
      'History',
      'Needs You',
      'Tasks',
      'Findings',
      'Delivered Files',
      'Plugins',
    ];
    // Wait for the names, not a count: Getting Started appears only once the
    // extension has started, after the panes the manifest alone provides.
    await expect
      .poll(
        async () => {
          const shown = (await panes.allInnerTexts()).join(' | ');
          return expected.filter((name) => !shown.includes(name));
        },
        { timeout: 60_000 },
      )
      .toEqual([]);
  });

  test('the chat view renders a webview rather than an empty panel', async () => {
    await openContainer();
    // VS Code hosts a webview in a document-level overlay, not inside the pane
    // element, so the pane being present proves nothing about the webview.
    const frame = session.window.locator('iframe').first();

    await expect(frame).toBeAttached({ timeout: 60_000 });
    expect(await session.window.locator('iframe').count()).toBeGreaterThan(0);
  });

  test('the palette offers the command that opens the chat', async () => {
    const label = labelFor('clawAI.openChat');

    expect(await paletteOffers(session.window, label)).toBe(true);
  });

  test('the palette offers the connect command', async () => {
    const label = labelFor('clawAI.connect');

    expect(await paletteOffers(session.window, label)).toBe(true);
  });

  test('the palette offers the usage command', async () => {
    const label = labelFor('clawAI.showUsage');

    expect(await paletteOffers(session.window, label)).toBe(true);
  });

  test('no extension error notification is showing', async () => {
    // An extension that throws during activation reports it here, and every
    // other assertion in this file can still pass while it does.
    const errors = session.window.locator('.notifications-toasts .notification-list-item-message');
    const count = await errors.count();
    const messages: string[] = [];
    for (let index = 0; index < count; index += 1) {
      messages.push(await errors.nth(index).innerText());
    }

    expect(messages.filter((message) => /clawai/iu.test(message))).toEqual([]);
  });
});
