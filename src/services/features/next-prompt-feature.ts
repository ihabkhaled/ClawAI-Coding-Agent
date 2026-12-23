import * as vscode from 'vscode';
import { z } from 'zod';

import { parseNextPromptRequest } from '../../core/next-prompt';
import {
  NEXT_PROMPT_DAILY_DEFAULT,
  NEXT_PROMPT_DAILY_SETTING,
  NEXT_PROMPT_EXTRA_ID,
  NEXT_PROMPT_READ_MESSAGES,
  NEXT_PROMPT_SETTING,
  NEXT_PROMPT_USAGE_KEY,
} from '../../core/next-prompt.constants';
import { DailyAllowance } from '../daily-allowance';
import { userSetting } from '../feature-settings';
import { NextPromptService } from '../next-prompt-service';

import type { NextPromptMessage } from '../../core/next-prompt.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

function createService(host: FeatureHost): NextPromptService {
  const allowance = new DailyAllowance(host.context.globalState, NEXT_PROMPT_USAGE_KEY, () =>
    userSetting(
      NEXT_PROMPT_DAILY_SETTING,
      z.number().int().min(1).max(1000),
      NEXT_PROMPT_DAILY_DEFAULT,
    ),
  );
  return new NextPromptService({
    takeDaily: () => allowance.take(),
    enabled: () =>
      vscode.workspace.isTrusted && userSetting(NEXT_PROMPT_SETTING, z.boolean(), false),
    snapshot: () => host.state.snapshot,
    messages: (threadId) => host.backend().listMessages(threadId, NEXT_PROMPT_READ_MESSAGES),
    ask: (prompt, signal) =>
      host.models.ask({ title: vscode.l10n.t('Suggested next message'), prompt }, signal),
    publish: (message) => {
      host.chatView.postExtra(NEXT_PROMPT_EXTRA_ID, message).catch((error: unknown) => {
        host.logger.warn('The next message suggestion could not reach the panel.', error);
      });
    },
    failed: (error) => {
      host.logger.warn('No next message could be suggested.', error);
    },
    now: () => Date.now(),
  });
}

/** Offers one next message after an answer. Off unless the user switched it on. */
export const registerNextPrompt: RegisterFeature = (host) => {
  const service = createService(host);
  const unsubscribe = host.state.subscribe((snapshot) => {
    service.observe(snapshot);
  });
  return [
    service,
    { dispose: unsubscribe },
    host.chatView.extras.on(NEXT_PROMPT_EXTRA_ID, async (payload, panel) => {
      const request = parseNextPromptRequest(payload);
      if (request === undefined) return;
      const { threadId, type } = request;
      if (type === 'drop') {
        service.drop(threadId);
        return;
      }
      const text = await service.suggest(threadId);
      if (text === undefined) return;
      const message: NextPromptMessage = { type: 'suggestion', threadId, text };
      await panel.reply(message);
    }),
  ];
};
