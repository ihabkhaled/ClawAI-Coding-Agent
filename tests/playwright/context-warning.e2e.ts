import { expect, test } from '@playwright/test';

import { localModel, sendState } from './fixtures';

/**
 * A small window on purpose. The composer caps a prompt at 20 000 characters,
 * about five thousand tokens, so with a large window the draft alone can never
 * overflow — in practice the warning fires from accumulated history. A narrow
 * model is how the boundary is reachable in one message.
 */
const narrowModel = { ...localModel, key: 'OLLAMA:narrow', contextTokens: 4_096 };

async function withNarrowModel(page: Parameters<typeof sendState>[0]): Promise<void> {
  await sendState(page, {
    models: [narrowModel],
    selectedModel: narrowModel.key,
    routingMode: 'MANUAL_MODEL',
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('says nothing when there is plenty of room', async ({ page }) => {
  await withNarrowModel(page);
  await page.locator('#prompt').fill('short question');

  await expect(page.locator('#contextWarning')).toBeHidden();
});

test('warns while the user can still act on it', async ({ page }) => {
  await withNarrowModel(page);
  // 4096 window: 1024 reserved, 3072 for the prompt, warning above 2611.
  await page.locator('#prompt').fill('x'.repeat(10_600));

  await expect(page.locator('#contextWarning')).toHaveAttribute('data-level', 'tight');
});

test('says plainly when the message will not fit', async ({ page }) => {
  await withNarrowModel(page);
  await page.locator('#prompt').fill('x'.repeat(13_000));

  await expect(page.locator('#contextWarning')).toHaveAttribute('data-level', 'over');
});

test('says nothing it cannot know under automatic routing', async ({ page }) => {
  await sendState(page, { models: [narrowModel], routingMode: 'AUTO' });
  await page.locator('#prompt').fill('x'.repeat(13_000));

  await expect(page.locator('#contextWarning')).toBeHidden();
});

/** A saved turn as the provider counted it: every request sent the turns before it again. */
function savedStep(id: string, inputTokens: number) {
  return {
    id,
    role: 'ASSISTANT',
    content: `step ${id}`,
    provider: 'OLLAMA',
    model: 'narrow',
    inputTokens,
    outputTokens: 10,
    createdAt: '2026-12-23T10:00:00.000Z',
  };
}

test('counts what the window holds, not the sum of every step', async ({ page }) => {
  await withNarrowModel(page);
  await page.evaluate(
    (messages) => {
      window.__clawMock.send({
        type: 'session',
        session: {
          createdAt: 1,
          sessionId: 'session-steps',
          subject: 'Steps',
          threadId: 'thread-steps',
          updatedAt: 2,
        },
      });
      window.__clawMock.send({ type: 'historyLoaded', messages });
    },
    [savedStep('a', 900), savedStep('b', 1_000), savedStep('c', 1_100), savedStep('d', 1_200)],
  );

  await expect(page.locator('#tokenCount')).toContainText('1210 / 4096');
  await expect(page.locator('#conversationTokenMeter')).toHaveAttribute('title', /4240 tokens/u);
  await expect(page.locator('#contextWarning')).toBeHidden();
});
