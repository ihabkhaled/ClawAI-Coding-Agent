import { truncate, writeFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { fakeStripeKey } from '../helpers/fake-secrets';

import { localModel, sendState, type MockBridge } from './fixtures';

import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __clawMock: MockBridge;
    __finishAttachmentRead?: () => void;
  }
}

const browserIssues = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const issues: string[] = [];
  browserIssues.set(page, issues);
  page.on('pageerror', (error) => {
    issues.push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      issues.push(message.text());
    }
  });
  await page.goto('/');
  await sendState(page);
});

test.afterEach(async ({ page }) => {
  expect(browserIssues.get(page)).toEqual([]);
});

// Firefox gives a scripted ClipboardEvent its own empty clipboard, so a pasted file cannot be
// simulated there (proved: clipboardData.files.length is 0 while the DataTransfer holds 1 file).
const FIREFOX_SCRIPTED_PASTE = 'Firefox drops the files of a scripted paste event';

/** The messages of type `agent` the mock bridge has posted so far. */
async function agentMessages(page: Page): Promise<{ type?: string }[]> {
  const raw = await page.evaluate(() => JSON.stringify(window.__clawMock.messages));
  return (JSON.parse(raw) as { type?: string }[]).filter((m) => m.type === 'agent');
}

test('Enter sends and Shift+Enter inserts a newline', async ({ page }) => {
  const prompt = page.locator('#prompt');
  await prompt.fill('First line');
  await prompt.press('Shift+Enter');
  await expect(prompt).toHaveValue('First line\n');
  expect(await agentMessages(page)).toEqual([]);

  await prompt.press('End');
  await prompt.pressSequentially('Second line');
  await prompt.press('Enter');
  await expect
    .poll(() => page.evaluate(() => window.__clawMock.messages.at(-1)))
    .toMatchObject({ type: 'agent', content: 'First line\nSecond line' });
  await expect(prompt).toHaveValue('');
});

test('Control+Enter inserts a newline and sends nothing', async ({ page }) => {
  const prompt = page.locator('#prompt');
  await prompt.fill('First line');
  await prompt.press('Control+Enter');
  await expect(prompt).toHaveValue('First line\n');
  expect(await agentMessages(page)).toEqual([]);
});

test('recalls submitted prompts with ArrowUp and walks forward with ArrowDown', async ({
  page,
}) => {
  const prompt = page.locator('#prompt');
  const composer = page.locator('#composer');

  await prompt.fill('Inspect the workspace');
  await composer.evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });
  await prompt.fill('Run the focused tests');
  await composer.evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });

  await expect(prompt).toHaveValue('');
  await prompt.press('ArrowUp');
  await expect(prompt).toHaveValue('Run the focused tests');
  await prompt.press('ArrowUp');
  await expect(prompt).toHaveValue('Inspect the workspace');
  await prompt.press('ArrowDown');
  await expect(prompt).toHaveValue('Run the focused tests');
  await prompt.press('ArrowDown');
  await expect(prompt).toHaveValue('');
});

test('snapshots the selected model into a prompt sent immediately after changing it', async ({
  page,
}) => {
  await page.locator('#modelSelect').selectOption(localModel.key);
  await page.locator('#prompt').fill('Create the selected-model file');
  await page.locator('#composer').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });

  await expect
    .poll(() => page.evaluate(() => window.__clawMock.messages.at(-1)))
    .toEqual({
      type: 'agent',
      content: 'Create the selected-model file',
      contextMode: 'smart',
      researchMode: 'AUTO',
      modelKey: localModel.key,
      requestId: expect.any(String),
    });
});

for (const [name, selectedModel, sent] of [
  ['nothing was picked', '', 'AUTO'],
  ['the picked model is gone, never another one', 'OLLAMA:removed', 'OLLAMA:removed'],
] as const) {
  test(`sends a named model when ${name}`, async ({ page }) => {
    await sendState(page, { routingMode: 'MANUAL_MODEL', selectedModel });

    await page.locator('#prompt').fill('Say hello');
    await page.locator('#composer').evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
    });

    await expect
      .poll(() => page.evaluate(() => window.__clawMock.messages.at(-1)))
      .toMatchObject({ modelKey: sent });
    await expect(page.locator('#modelSelect')).toHaveValue(sent);
  });
}

test('pastes screenshots and files into the composer and sends immutable attachment bytes', async ({
  browserName,
  page,
}) => {
  test.skip(browserName === 'firefox', FIREFOX_SCRIPTED_PASTE);
  await page.locator('#prompt').evaluate((prompt) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array([99, 108, 97, 119])], 'screen.png', { type: 'image/png' }),
    );
    prompt.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        clipboardData: transfer,
      }),
    );
  });

  await expect(page.locator('#attachmentList')).toContainText('screen.png');
  await page.locator('#prompt').fill('Explain this screenshot');
  await page.locator('#composer').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });

  await expect
    .poll(() => page.evaluate(() => window.__clawMock.messages.at(-1)))
    .toEqual({
      type: 'agent',
      attachments: [
        {
          clientId: expect.any(String),
          content: 'Y2xhdw==',
          filename: 'screen.png',
          mimeType: 'image/png',
          sizeBytes: 4,
        },
      ],
      content: 'Explain this screenshot',
      contextMode: 'smart',
      researchMode: 'AUTO',
      modelKey: 'AUTO',
      requestId: expect.any(String),
    });
  await expect(page.locator('.message-user').last()).toContainText('screen.png');
  await expect(page.locator('#attachmentList')).toBeEmpty();
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(window.__clawMock.state)))
    .not.toContain('Y2xhdw==');
});

test('keeps clipboard text paste available while attaching clipboard files', async ({
  browserName,
  page,
}) => {
  test.skip(browserName === 'firefox', FIREFOX_SCRIPTED_PASTE);
  const defaultPrevented = await page.locator('#prompt').evaluate((prompt) => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'Please inspect this screenshot');
    transfer.items.add(new File(['image'], 'screen.png', { type: 'image/png' }));
    const event = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: transfer,
    });
    prompt.dispatchEvent(event);
    return event.defaultPrevented;
  });

  expect(defaultPrevented).toBe(false);
  await expect(page.locator('#attachmentList')).toContainText('screen.png');
});

test('queues rapid paste batches instead of silently dropping the second file', async ({
  browserName,
  page,
}) => {
  test.skip(browserName === 'firefox', FIREFOX_SCRIPTED_PASTE);
  await page.locator('#prompt').evaluate((prompt) => {
    const batches: [string, string][] = [
      ['first.txt', 'first'],
      ['second.txt', 'second'],
    ];
    for (const [filename, content] of batches) {
      const transfer = new DataTransfer();
      transfer.items.add(new File([content], filename, { type: 'text/plain' }));
      prompt.dispatchEvent(
        new ClipboardEvent('paste', {
          bubbles: true,
          clipboardData: transfer,
        }),
      );
    }
  });

  await expect(page.locator('#attachmentList')).toContainText('first.txt');
  await expect(page.locator('#attachmentList')).toContainText('second.txt');
  await expect(page.locator('.attachment-chip')).toHaveCount(2);
});

test('accepts a dropped video and renders it without forcing the file picker', async ({ page }) => {
  await page.locator('#composer').evaluate((composer) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112])], 'demo.mp4', {
        type: 'video/mp4',
      }),
    );
    composer.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        dataTransfer: transfer,
      }),
    );
  });

  await expect(page.locator('#attachmentList')).toContainText('demo.mp4');
  await expect(page.locator('#attachmentList')).toContainText('8 B');
});

test('adds files with the picker, renders an accessible chip, and removes them', async ({
  page,
}) => {
  await expect(page.locator('#attachmentInput')).toHaveAttribute(
    'accept',
    /image\/png.*video\/mp4/u,
  );
  await page.locator('#attachmentInput').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('private composer bytes'),
  });

  const chip = page.locator('.attachment-chip');
  await expect(chip).toContainText('notes.txt');
  await expect(chip).toContainText('22 B');
  await expect(chip.getByRole('button', { name: 'Remove notes.txt' })).toBeVisible();

  await chip.getByRole('button', { name: 'Remove notes.txt' }).click();
  await expect(page.locator('#attachmentList')).toBeEmpty();
  await expect(page.locator('#attachmentTray')).toBeHidden();
});

test('rejects empty and unsupported files before adding composer chips', async ({ page }) => {
  await page.locator('#attachmentInput').setInputFiles({
    name: 'empty.txt',
    mimeType: 'text/plain',
    buffer: Buffer.alloc(0),
  });
  await expect(page.locator('#attachmentStatus')).toHaveText('Empty files cannot be attached.');
  await expect(page.locator('#attachmentList')).toBeEmpty();

  await page.locator('#attachmentInput').setInputFiles({
    name: 'unsupported.exe',
    mimeType: 'application/x-msdownload',
    buffer: Buffer.from('program'),
  });
  await expect(page.locator('#attachmentStatus')).toHaveText(
    'This file type is not supported. (unsupported.exe)',
  );
  await expect(page.locator('#attachmentList')).toBeEmpty();
  await expect(page.locator('#prompt')).toBeFocused();
});

test('attaches an audio file', async ({ page }) => {
  await page.locator('#attachmentInput').setInputFiles({
    name: 'note.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('audio'),
  });
  await expect(page.locator('#attachmentList')).toContainText('note.mp3');
});

test('rejects oversized attachments before reading their bytes', async ({ page }, testInfo) => {
  // A real file: Playwright refuses an in-memory one over 50 MB.
  const path = testInfo.outputPath('too-large.mp4');
  await writeFile(path, '');
  await truncate(path, 50 * 1024 * 1024 + 1);
  await page.locator('#attachmentInput').setInputFiles(path);

  await expect(page.locator('#attachmentStatus')).toHaveText(
    'Each attachment must be 50 MiB or smaller.',
  );
  await expect(page.locator('#attachmentList')).toBeEmpty();
});

test('keeps Send disabled when state refreshes during an attachment read', async ({
  browserName,
  page,
}) => {
  test.skip(browserName === 'firefox', FIREFOX_SCRIPTED_PASTE);
  // A draft is needed first: Send stays disabled while the prompt is empty, so
  // without it the final assertion could not tell the two reasons apart.
  await page.locator('#prompt').fill('Inspect the pasted file');
  await page.evaluate(() => {
    class DeferredFileReader {
      error: DOMException | null = null;
      result: string | ArrayBuffer | null = null;
      private readonly listeners = new Map<string, EventListener>();

      addEventListener(type: string, listener: EventListener): void {
        this.listeners.set(type, listener);
      }

      readAsDataURL(): void {
        window.__finishAttachmentRead = () => {
          this.result = 'data:text/plain;base64,c2xvdw==';
          this.listeners.get('load')?.(new Event('load'));
        };
      }
    }
    Object.defineProperty(window, 'FileReader', {
      configurable: true,
      value: DeferredFileReader,
    });
    const transfer = new DataTransfer();
    transfer.items.add(new File(['slow'], 'slow.txt', { type: 'text/plain' }));
    document.querySelector('#prompt')?.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        clipboardData: transfer,
      }),
    );
  });

  await expect(page.locator('#sendButton')).toBeDisabled();
  await sendState(page);
  await expect(page.locator('#sendButton')).toBeDisabled();

  await page.evaluate(() => window.__finishAttachmentRead?.());
  await expect(page.locator('#sendButton')).toBeEnabled();
  await expect(page.locator('#attachmentList')).toContainText('slow.txt');
});

test('shows attachment ownership in the request queue', async ({ page }) => {
  await page.locator('#attachmentInput').setInputFiles({
    name: 'queued.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('queued'),
  });
  await page.locator('#prompt').fill('Inspect the queued file');
  await page.locator('#composer').evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
  });
  const request = (await page.evaluate(() => window.__clawMock.messages.at(-1))) as {
    requestId: string;
  };

  await sendState(page, {
    busy: true,
    generationQueue: {
      active: [],
      capacity: 2,
      pending: [
        {
          concurrencyKey: 'chat-a',
          id: request.requestId,
          kind: 'agent',
          modelLabel: 'Qwen 2.5 Coder 7B',
          prompt: 'Inspect the queued file',
        },
      ],
    },
  });

  await expect(page.locator('.waiting-run')).toContainText('1 attachment · 6 B');
});

test('clears account-bound draft attachments and ignores a late file read', async ({ page }) => {
  await page.locator('#attachmentInput').setInputFiles({
    name: 'account-a.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('account a'),
  });
  await page.locator('#prompt').fill('Account A draft');
  await expect(page.locator('#attachmentList')).toContainText('account-a.txt');

  await page.evaluate(() => {
    window.__clawMock.send({ type: 'accountReset' });
  });
  await expect(page.locator('#prompt')).toHaveValue('');
  await expect(page.locator('#attachmentList')).toBeEmpty();

  await page.evaluate(() => {
    class DeferredFileReader {
      error: DOMException | null = null;
      result: string | ArrayBuffer | null = null;
      private readonly listeners = new Map<string, EventListener>();

      addEventListener(type: string, listener: EventListener): void {
        this.listeners.set(type, listener);
      }

      readAsDataURL(): void {
        window.__finishAttachmentRead = () => {
          this.result = 'data:text/plain;base64,bGF0ZQ==';
          this.listeners.get('load')?.(new Event('load'));
        };
      }
    }
    Object.defineProperty(window, 'FileReader', {
      configurable: true,
      value: DeferredFileReader,
    });
    const transfer = new DataTransfer();
    transfer.items.add(new File(['late'], 'late.txt', { type: 'text/plain' }));
    document.querySelector('#prompt')?.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        clipboardData: transfer,
      }),
    );
    window.__clawMock.send({ type: 'accountReset' });
    window.__finishAttachmentRead?.();
  });

  await expect(page.locator('#attachmentList')).toBeEmpty();
  await expect(page.locator('#attachmentTray')).toBeHidden();
});

// The host refuses these whatever the webview does. Refusing here too is what
// turns the generic "invalid request" into a message naming the file.
test('refuses a credential-shaped attachment by name', async ({ page }) => {
  await page.locator('#attachmentInput').setInputFiles({
    name: '.env',
    mimeType: 'text/plain',
    buffer: Buffer.from(`STRIPE_SECRET_KEY=${fakeStripeKey('example')}`),
  });

  await expect(page.locator('#attachmentStatus')).toHaveText(
    'This file looks like it holds a secret and cannot be attached.',
  );
  await expect(page.locator('#attachmentList')).toBeEmpty();
});

// The shared predicate distinguishes a credential store from code that
// implements one, and the composer must not be stricter than the host.
test('still attaches source that merely implements a credential feature', async ({ page }) => {
  await page.locator('#attachmentInput').setInputFiles({
    name: 'password-reset.controller.ts',
    mimeType: 'application/typescript',
    buffer: Buffer.from('export class PasswordResetController {}'),
  });

  await expect(page.locator('#attachmentList')).not.toBeEmpty();
});
