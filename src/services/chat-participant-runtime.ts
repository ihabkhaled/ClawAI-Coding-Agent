import { z } from 'zod';

import { chatCarriers, planRuntimeChat, runsWithNoTools } from './runtime-chat';
import { runStudioRequest } from './studio-request';

import type { ChatViewProvider } from '../webview/chat-view-provider';
import type {
  ParticipantRuntimeParts,
  ParticipantRuntimeTurn,
} from './chat-participant-runtime.types';

const answerSchema = z.object({ content: z.string() });

/**
 * One `@clawai` turn as a read-only Runtime V2 run. The editor's chat shows one
 * finished answer, so the run's panel output is collected instead of drawn.
 * Undefined means V2 does not carry this turn: use the older path.
 */
export async function answerOnRuntime(
  parts: ParticipantRuntimeParts,
  turn: ParticipantRuntimeTurn,
  activateThread: (threadId: string, requestId: string) => void,
): Promise<string | undefined> {
  const { runtime, state, chat } = parts;
  if (runtime === undefined) return undefined;
  const { content, collected, contextMode, requestId, selection, session, signal } = turn;
  const prompt = await planRuntimeChat(runtime, state, {
    contextMode,
    requestId,
    selection,
    session,
    prompt: () => Promise.resolve(content),
  });
  if (prompt === undefined) return undefined;
  let answer = '';
  let failure: string | undefined;
  const collector: Pick<ChatViewProvider, 'postError' | 'postEvent' | 'postResult'> = {
    postError: (message) => {
      failure = message;
      return Promise.resolve();
    },
    postEvent: () => Promise.resolve(),
    postResult: (result) => {
      answer = answerSchema.parse(result).content;
      return Promise.resolve();
    },
  };
  const carriers = chatCarriers(state, { content, selection }, collected);
  await runStudioRequest(
    {
      // The projector calls only the three methods above.
      view: () => collector as ChatViewProvider,
      logger: runtime.logger,
      studio: runtime.studio,
      acquireAttachments: () => Promise.reject(new Error('The participant sends no files.')),
      thread: async () => {
        const threadId = await chat.createThread({ content, ...selection });
        activateThread(threadId, requestId);
        return threadId;
      },
    },
    {
      prompt,
      attachments: [],
      selection,
      requestId,
      signal,
      readOnly: true,
      ...(runsWithNoTools(state) === undefined ? {} : { noTools: true }),
      ...(Object.keys(carriers).length === 0 ? {} : { carriers }),
    },
  );
  if (failure !== undefined) throw new Error(failure);
  return answer;
}
