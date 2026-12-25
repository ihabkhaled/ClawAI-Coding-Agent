import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { fakeBackendSettings } from './fake-backend';
import { startFeatureBackend } from './goal-review-merge-backend';
import {
  chatFrame,
  installExtension,
  launchVscode,
  runCommandFromPalette,
  seedWorkspace,
  signInToFakeBackend,
} from './vscode-harness';

import type { FakeBackend, FakeRequest } from './fake-backend';
import type { VscodeSession } from './vscode-harness';

/**
 * Goal mode, "Review my changes" and merge conflict help, run as a user runs them: from the command
 * palette of the real editor. Each test passes only when the fake backend received the question.
 */
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const VSIX = path.join('builds', `clawai-coding-agent-${manifest.version}.vsix`);

let backend: FakeBackend;
let session: VscodeSession;
let extensionsDirectory: string;
let workspace: string;

function git(...args: readonly string[]): void {
  execFileSync('git', ['-c', 'user.name=Lane', '-c', 'user.email=lane@example.com', ...args], {
    cwd: workspace,
    stdio: 'ignore',
  });
}

/** A repository stopped in a merge: `src/app.ts` is conflicted, `README.md` is changed. */
function seedMergeInProgress(): void {
  const app = path.join(workspace, 'src', 'app.ts');
  git('init', '-b', 'main');
  git('add', '-A');
  git('commit', '-m', 'first');
  git('checkout', '-b', 'feature');
  writeFileSync(app, 'export const greeting = "theirs";\n');
  git('commit', '-am', 'theirs');
  git('checkout', 'main');
  writeFileSync(app, 'export const greeting = "ours";\n');
  git('commit', '-am', 'ours');
  try {
    git('merge', 'feature');
  } catch {
    // The conflict is the point.
  }
  writeFileSync(path.join(workspace, 'README.md'), '# Fixture project\n\nOne uncommitted line.\n');
}

function posted(method: string, route: string): FakeRequest[] {
  return backend.requests.filter((r) => r.method === method && r.path === route);
}

function seen(): string {
  return backend.requests.map((request) => `${request.method} ${request.path}`).join(', ');
}

async function toasts(): Promise<string> {
  const texts = await session.window.locator('.notifications-toasts').allTextContents();
  return texts.join(' ');
}

async function expectToast(text: RegExp): Promise<void> {
  await expect.poll(toasts, { timeout: 90_000, message: `Backend saw: ${seen()}` }).toMatch(text);
}

async function pressDialogButton(name: string): Promise<void> {
  await session.window
    .locator('.monaco-dialog-box')
    .getByRole('button', { name, exact: true })
    .click({ timeout: 60_000 });
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  test.setTimeout(420_000);
  backend = await startFeatureBackend('Scripted reply from the fake backend.');
  extensionsDirectory = mkdtempSync(path.join(tmpdir(), 'claw-grm-ext-'));
  await installExtension(VSIX, extensionsDirectory);
  workspace = seedWorkspace();
  session = await launchVscode({
    extensionsDirectory,
    workspace,
    // DOM dialogs, so the lane can press their buttons.
    settings: { ...fakeBackendSettings(backend), 'window.dialogStyle': 'custom' },
    stubBrowser: true,
  });
  await session.window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();
  await signInToFakeBackend(session, backend);
  // After sign-in, so the editor's own Git notices do not take the keyboard while it types.
  seedMergeInProgress();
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
  await runCommandFromPalette(session.window, 'Notifications: Clear All Notifications');
});

test('Review my changes: confirming starts one reviewer run per dimension', async () => {
  const before = posted('POST', '/chat-messages/runtime/runs').length;
  await runCommandFromPalette(session.window, 'ClawAI: Find Problems in My Git Changes');
  await session.window
    .locator('.quick-input-list .monaco-list-row', { hasText: 'Uncommitted changes' })
    .click({ timeout: 30_000 });
  await pressDialogButton('Review');
  await expectToast(/Review found 0 finding\(s\)/u);
  const runs = posted('POST', '/chat-messages/runtime/runs').slice(before);
  expect(runs.length, seen()).toBe(4);
  expect(JSON.stringify(runs[0]?.body)).toContain('Review this change for');
  expect(await toasts()).not.toContain('did not finish');
});

test('Merge conflicts: the command asks the model and offers its resolution', async () => {
  backend.setAnswer(
    JSON.stringify({
      resolvedText: 'export const greeting = "both";',
      reason: 'Keeps the two changes.',
      confidence: 'high',
    }),
  );
  await runCommandFromPalette(session.window, 'ClawAI: Resolve Merge Conflicts');
  await pressDialogButton('Continue');
  await expect(session.window.locator('.monaco-dialog-box')).toContainText(
    'Keeps the two changes.',
    { timeout: 60_000 },
  );
  const asked = posted('POST', '/chat-messages');
  expect(asked.length, seen()).toBe(1);
  expect(JSON.stringify(asked[0]?.body)).toContain('greeting');
  await session.window.keyboard.press('Escape');
  await expectToast(/was not applied/u);
});

test('Goal mode: the command opens the form and Start runs the agent until the check passes', async () => {
  backend.setAnswer('Done.');
  const before = posted('POST', '/chat-messages/runtime/runs').length;
  await runCommandFromPalette(session.window, 'ClawAI: Work Until My Checks Pass (Goal Mode)');
  const panel = await chatFrame(session.window, 'Start goal mode', 60_000);
  await panel.locator('#goalStatement').fill('Keep the project healthy');
  await panel.locator('.goal-check-text').fill('node --version');
  await panel.locator('#goalMaxTurns').fill('2');
  await panel.locator('#goalMaxMinutes').fill('5');
  await panel.locator('#goalMaxSpend').fill('1');
  await panel.locator('#goalStart').click();
  // The default permission mode may ask before the check command runs.
  const approve = panel.getByRole('button', { name: /^(Approve|Allow)/u }).first();
  await expect
    .poll(
      async () => {
        if (await approve.isVisible().catch(() => false))
          await approve.click().catch(() => undefined);
        return `${await toasts()} ${await panel.locator('#goalMode').innerText()}`;
      },
      { timeout: 90_000, message: `Backend saw: ${seen()}` },
    )
    .toMatch(/Goal reached/u);
  const runs = posted('POST', '/chat-messages/runtime/runs').slice(before);
  expect(runs.length, seen()).toBe(1);
  expect(JSON.stringify(runs[0]?.body)).toContain('Keep the project healthy');
});
