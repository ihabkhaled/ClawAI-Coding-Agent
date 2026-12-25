import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { fakeBackendSettings } from './fake-backend';
import { startFeatureBackend } from './goal-review-merge-backend';
import {
  installExtension,
  launchVscode,
  runCommandFromPalette,
  seedWorkspace,
  signInToFakeBackend,
} from './vscode-harness';

import type { FakeBackend } from './fake-backend';
import type { VscodeSession } from './vscode-harness';

/**
 * Each command added in 1.147 to 1.151 that needs no outside service, run from the palette of the
 * real editor. It passes only when the person sees the expected thing, or the fake backend is asked.
 */
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const VSIX = path.join('builds', `clawai-coding-agent-${manifest.version}.vsix`);

interface Feature {
  readonly title: string;
  /** Text the person must see (notification, quick pick, input box, dialog or editor tab). */
  readonly sees?: RegExp;
  /** A request the fake backend must receive. */
  readonly asks?: string;
  /** Opened in the editor first, with its first line selected. */
  readonly open?: string;
}

const FEATURES: readonly Feature[] = [
  { title: 'What Can I Do Here?', sees: /New Chat Ask Ask About/u },
  { title: 'Connect a Platform', sees: /GitHub/u },
  { title: 'Show Connected Platforms', sees: /platform|connect/iu },
  { title: 'Show What ClawAI Changed', sees: /chang|nothing|no file/iu },
  { title: "Undo Files from ClawAI's Last Run", sees: /undo|nothing|no file|chang/iu },
  { title: 'Fix Last Terminal Failure with ClawAI', sees: /terminal/iu },
  { title: 'Open the Plan to Comment and Approve', sees: /plan/iu },
  { title: 'Manage Agent Worktrees', sees: /worktree/iu },
  { title: 'Show What I Did on a Day', sees: /day|date|today/iu },
  { title: 'Import From Other Coding Agents', sees: /import|found|nothing/iu },
  { title: 'New Spec', sees: /spec|feature|build/iu },
  { title: 'Start Debug Mode', sees: /bug|debug/iu },
  { title: 'Set Up Second-Opinion Models', sees: /model/iu },
  { title: 'Watch CI and Fix Failures', sees: /CI|GitHub|turn on/iu },
  { title: 'Check Pull Requests Waiting for Me', sees: /pull request|turn on/iu },
  { title: 'Save Answer or Selection as', sees: /answer|select|format|save/iu, open: 'README.md' },
  { title: 'Convert Mermaid Diagram to a File', sees: /mermaid|diagram/iu },
  { title: 'Draw a Diagram of This Folder or File', sees: /diagram|draw/iu, open: 'src/app.ts' },
  { title: 'Follow the Agent in the Editor', sees: /follow/iu },
  { title: 'Show the Rules in Use for the Current File', sees: /rule/iu, open: 'src/app.ts' },
  { title: 'Let Another Model Approve Routine Actions', sees: /model|approve/iu },
  { title: 'Add database connection', sees: /database|connection|name/iu },
  { title: 'Use My ClawAI Connections', sees: /connection/iu },
  { title: 'Branch Conversation', sees: /branch|conversation/iu },
  { title: 'Turn Failure Reports On or Off', sees: /report/iu },
  { title: 'Start a Platform Workflow', sees: /workflow|platform/iu },
  { title: 'Show Project Notes', sees: /note|MEMORY/iu },
  { title: 'Create an image with ClawAI', sees: /image|model|describe|trust/iu },
  { title: 'Write Commit Message', asks: '/chat-messages' },
  { title: 'Draw a Code Map', sees: /map/iu, open: 'src/app.ts' },
  { title: 'Explain This Symbol', asks: '/chat-messages', open: 'src/app.ts' },
  {
    title: 'Fix Selected Output with ClawAI',
    sees: /Select output text/u,
    open: 'README.md',
  },
];

let backend: FakeBackend;
let session: VscodeSession;
let extensionsDirectory: string;
let workspace: string;

test.beforeAll(async () => {
  test.setTimeout(600_000);
  backend = await startFeatureBackend('Scripted reply from the fake backend.');
  extensionsDirectory = mkdtempSync(path.join(tmpdir(), 'claw-smoke-ext-'));
  await installExtension(VSIX, extensionsDirectory);
  workspace = seedWorkspace();
  const git = (...args: readonly string[]): void => {
    execFileSync('git', ['-c', 'user.name=Lane', '-c', 'user.email=lane@example.com', ...args], {
      cwd: workspace,
      stdio: 'ignore',
    });
  };
  git('init', '-b', 'main');
  git('add', '-A');
  git('commit', '-m', 'first');
  writeFileSync(path.join(workspace, 'README.md'), '# Fixture project\n\nOne uncommitted line.\n');
  git('add', '-A');
  session = await launchVscode({
    extensionsDirectory,
    workspace,
    settings: { ...fakeBackendSettings(backend), 'window.dialogStyle': 'custom' },
    stubBrowser: true,
  });
  await session.window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();
  await signInToFakeBackend(session, backend);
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

async function settle(): Promise<void> {
  for (let press = 0; press < 3; press += 1) await session.window.keyboard.press('Escape');
  await runCommandFromPalette(session.window, 'Notifications: Clear All Notifications');
  await runCommandFromPalette(session.window, 'View: Close All Editors');
  await session.window.waitForTimeout(500);
}

async function paletteStillOpen(): Promise<boolean> {
  // `evaluateAll` never waits, so a palette that closes meanwhile cannot hang the poll.
  const placeholders = await session.window
    .locator('.quick-input-widget:visible input')
    .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).placeholder));
  return placeholders.includes('Type the name of a command to run.');
}

/** Everything the person can read outside the side bar: prompts, notices, dialogs and tabs. */
async function visible(): Promise<string> {
  const parts = await Promise.all(
    [
      '.notifications-toasts',
      '.quick-input-widget:visible',
      '.monaco-dialog-box',
      '.tabs-container',
    ].map(async (selector) => {
      // The palette that is still open holds the command's own title; it proves nothing.
      if (selector === '.quick-input-widget:visible' && (await paletteStillOpen())) return '';
      const texts = await session.window.locator(selector).allInnerTexts();
      const values = await session.window
        .locator(`${selector} input`)
        .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).placeholder))
        .catch(() => [] as string[]);
      return [...texts, ...values].join(' ');
    }),
  );
  return parts.join(' | ').replace(/\s+/gu, ' ').trim();
}

for (const feature of FEATURES) {
  test(feature.title, async () => {
    await settle();
    if (feature.open !== undefined) {
      await session.window.keyboard.press('Control+P');
      await session.window.locator('.quick-input-widget input').fill(feature.open);
      await session.window.waitForTimeout(700);
      await session.window.keyboard.press('Enter');
      await session.window.waitForTimeout(700);
      await session.window.keyboard.press('Control+Home');
      await session.window.keyboard.press('Shift+End');
    }
    const before = backend.requests.length;
    const sent = (): boolean =>
      backend.requests
        .slice(before)
        .some((request) => request.method === 'POST' && request.path === feature.asks);
    await runCommandFromPalette(session.window, `ClawAI: ${feature.title}`);
    let seen = '';
    await expect
      .poll(
        async () => {
          seen = await visible();
          return feature.asks === undefined ? (feature.sees?.test(seen) ?? false) : sent();
        },
        { timeout: 20_000 },
      )
      .toBe(true)
      .finally(() => {
        const asked = backend.requests
          .slice(before)
          .map((request) => `${request.method} ${request.path}`);
        process.stdout.write(
          `OBSERVED|${feature.title}|${seen.slice(0, 260)}|${asked.join(', ').slice(0, 200)}\n`,
        );
      });
  });
}
