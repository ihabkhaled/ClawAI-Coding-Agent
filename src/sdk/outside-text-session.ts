import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { env } from 'node:process';

import { messagePageSchema } from '../backend/contracts';
import { headlessExitCode } from '../core/headless-outcome';
import { historyHoldsOutsideText } from '../core/outside-answer';
import { OUTSIDE_ANSWER_READ_LIMIT } from '../core/outside-answer.constants';
import { unlessStopped } from '../core/unless-stopped';
import { webText } from '../core/web-text';
import { headlessStateDirectory } from '../headless/headless-session-store';

import { outsideTextMark } from './outside-text';
import { OUTSIDE_TEXT_REFUSAL, OUTSIDE_TEXT_STORE_FILE } from './outside-text.constants';

import type { WebTextStore } from '../core/web-text.types';
import type { RuntimeTransportPort } from './agent-sdk.types';
import type { AgentConfig, AgentResult } from './create-agent.types';
import type { OutsideTextMark } from './outside-text.types';

function keptMarks(file: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? { ...parsed } : {};
  } catch {
    // Missing or unreadable state is "nothing kept yet".
    return {};
  }
}

/** Marks kept beside the command line's sessions, so a resumed thread keeps its own. */
function fileTextStore(): WebTextStore {
  const directory = headlessStateDirectory(env);
  const file = path.join(directory, OUTSIDE_TEXT_STORE_FILE);
  return {
    get: (key) => keptMarks(file)[key],
    update: (key, value) => {
      try {
        const kept = keptMarks(file)[key];
        const merged = [...new Set<unknown>([kept, value].flat().filter(Boolean))];
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        writeFileSync(file, JSON.stringify({ [key]: merged }), { mode: 0o600 });
      } catch {
        // The mark still holds for this process; a finished run is not failed over it.
      }
      return Promise.resolve();
    },
  };
}

/**
 * One agent's conversation as far as outside text goes: the mark its tools and
 * sub-agents share, kept with the thread, and a `blocked` result for a run that
 * had a change refused because of it.
 */
export function outsideTextConversation(
  given: AgentConfig,
  threadId: () => string | undefined,
): {
  readonly config: AgentConfig;
  readonly judged: (run: () => Promise<AgentResult>) => Promise<AgentResult>;
} {
  webText.useIfUnset(fileTextStore());
  const mark =
    given.outsideText ??
    outsideTextMark(() => {
      webText.mark(threadId());
    }, webText.holds(given.threadId));
  return {
    config: { ...given, outsideText: mark },
    judged: async (run) => {
      const before = mark.refusals();
      const result = await run();
      if (mark.holds()) webText.mark(result.threadId);
      if (mark.refusals() === before || result.outcome !== 'completed') return result;
      return {
        ...result,
        outcome: 'blocked',
        exitCode: headlessExitCode('blocked'),
        error: OUTSIDE_TEXT_REFUSAL,
      };
    },
  };
}

/**
 * Marks the conversation when an earlier answer on its thread was built from
 * outside text, such as one continued from the web app. A history that cannot
 * be read asks for this run only: call the result when the run is over.
 */
export async function markContinuedThread(
  transport: RuntimeTransportPort,
  token: string,
  thread: { readonly current: string | undefined; readonly given: string | undefined },
  mark: OutsideTextMark | undefined,
  signal?: AbortSignal,
): Promise<() => void> {
  const nothing = (): void => undefined;
  const { current, given } = thread;
  if (current === undefined || mark === undefined || mark.holds()) return nothing;
  const { accountRead } = transport;
  // Without a way to read, only a thread handed in from elsewhere is unknown.
  if (accountRead === undefined) return current === given ? mark.hold() : nothing;
  try {
    const path_ = `/chat-messages/thread/${encodeURIComponent(current)}?limit=${String(OUTSIDE_ANSWER_READ_LIMIT)}`;
    const holds = await historyHoldsOutsideText(async (before) => {
      const older = before === undefined ? '' : `&before=${encodeURIComponent(before)}`;
      const read = accountRead.call(transport, token, path_ + older);
      return messagePageSchema.parse(await unlessStopped(read, signal)).data;
    });
    if (holds) mark.mark();
    return nothing;
  } catch {
    signal?.throwIfAborted();
    return mark.hold();
  }
}
