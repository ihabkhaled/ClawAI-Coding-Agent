import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { FAKE_ACCESS_TOKEN, fakeBackendSettings, startFakeBackend } from './fake-backend';
import {
  installExtension,
  launchVscode,
  seedWorkspace,
  signInToFakeBackend,
} from './vscode-harness';

import type { FakeBackend } from './fake-backend';
import type { VscodeSession } from './vscode-harness';

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const VSIX = path.join('builds', `clawai-coding-agent-${manifest.version}.vsix`);
const ANSWER = 'The fake backend says hello back.';

let backend: FakeBackend;
let session: VscodeSession;
let extensionsDirectory: string;

test.beforeAll(async () => {
  backend = await startFakeBackend({ answer: ANSWER });
  extensionsDirectory = mkdtempSync(path.join(tmpdir(), 'claw-fake-ext-'));
  await installExtension(VSIX, extensionsDirectory);
  session = await launchVscode({
    extensionsDirectory,
    workspace: seedWorkspace(),
    settings: fakeBackendSettings(backend),
    stubBrowser: true,
  });
  await session.window.locator('.activitybar [aria-label*="ClawAI" i]').first().click();
});

test.afterAll(async () => {
  await session.close();
  await backend.close();
  try {
    rmSync(extensionsDirectory, { force: true, recursive: true });
  } catch {
    // Disposable either way.
  }
});

test('signs in to the fake backend and shows the scripted answer to "hello"', async () => {
  const chat = await signInToFakeBackend(session, backend);
  await chat.locator('#runMode').selectOption('agent', { timeout: 15_000 });
  await chat.locator('#prompt').fill('hello', { timeout: 15_000 });
  await chat.locator('#prompt').press('Control+Enter', { timeout: 15_000 });

  await expect(chat.locator('body'))
    .toContainText(ANSWER, { timeout: 60_000 })
    .catch(async (error: unknown) => {
      const seen = backend.requests.map((request) => `${request.method} ${request.path}`);
      const text = await chat.locator('body').innerText();
      throw new Error(
        `${String(error).slice(0, 200)}\nBackend saw: ${seen.join(', ')}\n${text.slice(text.indexOf('YOU'), text.indexOf('YOU') + 700)}`,
        { cause: error },
      );
    });

  const run = backend.requests.find(
    (request) => request.method === 'POST' && request.path === '/chat-messages/runtime/runs',
  );
  expect(run, 'the extension never started a run on the fake backend').toBeDefined();
  expect(run?.auth).toBe(`Bearer ${FAKE_ACCESS_TOKEN}`);
});
