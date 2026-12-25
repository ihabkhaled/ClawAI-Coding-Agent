import { createHash, randomUUID } from 'node:crypto';

import { effortBudget } from '../core/effort-mode';
import { readRuntimeEvents } from '../headless/runtime-event-stream';

import { VisionModelError } from './vision-errors';
import { VISION_PROMPT_FRAME } from './vision-tool.constants';

import type { HeadlessStreamEvent } from '../headless/headless-session.types';
import type { VisionRunParts, VisionRunQuestion } from './vision-run-http.types';

/*
 * The vision question as a Runtime V2 run with no tool, for a server that takes
 * one. Same thread, file and clean-up as the older path; only the send differs.
 */

const RUNS = '/chat-messages/runtime/runs';
const ZERO_EPOCHS = { account: 0, workspace: 0, target: 0, policy: 0 };
const FAILED: ReadonlySet<string> = new Set([
  'run.failed',
  'run.blocked',
  'run.paused',
  'run.cancelled',
]);

const sha = (value: unknown): string =>
  `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;

/** Whether this server takes a run with no tool. An unreadable answer means it does not. */
export async function takesVisionRun(parts: VisionRunParts): Promise<boolean> {
  try {
    const answer = await parts.call('/agent/runtime/protocol?include=start-fields', {
      signal: parts.signal,
    });
    const fields = (answer.startFields ?? {}) as Record<string, unknown>;
    return fields.emptyReadOnlyCatalog === true && fields.readOnly === true;
  } catch {
    parts.signal?.throwIfAborted();
    return false;
  }
}

function failureOf(event: HeadlessStreamEvent): VisionModelError {
  const reason = (event.payload?.reason ?? {}) as Record<string, unknown>;
  const code = typeof reason.code === 'string' ? reason.code : 'MODEL_ERROR';
  const message = typeof reason.message === 'string' ? reason.message : event.type;
  return new VisionModelError(code, message.slice(0, 200));
}

interface RunIds {
  readonly runId: string;
  readonly generation: string;
  readonly threadId: string;
}

async function answerOf(parts: VisionRunParts, run: RunIds, signal: AbortSignal): Promise<string> {
  let answer = '';
  const events = readRuntimeEvents({
    baseUrl: parts.baseUrl,
    token: parts.token() ?? '',
    run,
    signal,
    retry: { signal },
    fetcher: parts.fetcher,
  });
  for await (const event of events) {
    if (event.type === 'model.delta' && typeof event.payload?.text === 'string') {
      answer += event.payload.text;
    }
    if (FAILED.has(event.type)) throw failureOf(event);
    if (event.type === 'run.completed') {
      if (answer.trim().length > 0) return answer;
      break;
    }
  }
  signal.throwIfAborted();
  throw new VisionModelError('EMPTY_ANSWER', 'The vision model returned an empty answer.');
}

/** A run nobody follows keeps generating on the account's meter. */
async function cancel(parts: VisionRunParts, run: RunIds): Promise<void> {
  const query = new URLSearchParams({ threadId: run.threadId });
  try {
    await parts.call(`${RUNS}/${encodeURIComponent(run.runId)}/cancel?${query.toString()}`, {
      method: 'POST',
      body: {
        generation: run.generation,
        idempotencyKey: `idem.${randomUUID()}`,
        epochs: ZERO_EPOCHS,
        requestedAt: new Date().toISOString(),
      },
    });
  } catch {
    // Best effort: the caller is already being told why there is no answer.
  }
}

export async function askAsRun(
  parts: VisionRunParts,
  question: VisionRunQuestion,
): Promise<string> {
  const requestId = randomUUID();
  const started = await parts.call(RUNS, {
    method: 'POST',
    signal: parts.signal,
    body: {
      schemaVersion: '2.0',
      threadId: question.threadId,
      clientRequestId: requestId,
      idempotencyKey: `request:${requestId}`,
      prompt: VISION_PROMPT_FRAME + question.input.question,
      fileIds: [question.fileId],
      manifestHash: sha({}),
      toolCatalogHash: sha([]),
      toolDefinitions: [],
      provider: question.input.model.provider,
      model: question.input.model.modelKey,
      epochs: ZERO_EPOCHS,
      budget: effortBudget('LOW'),
      readOnly: true,
    },
  });
  const run: RunIds = {
    runId: String(started.runId),
    generation: String(started.generation),
    threadId: question.threadId,
  };
  const deadline = AbortSignal.timeout(parts.answerTimeoutMs);
  const signal = parts.signal === undefined ? deadline : AbortSignal.any([parts.signal, deadline]);
  try {
    return await answerOf(parts, run, signal);
  } catch (error: unknown) {
    if (!(error instanceof VisionModelError)) await cancel(parts, run);
    if (deadline.aborted) {
      throw new VisionModelError('TIMEOUT', 'The vision model did not answer in time.');
    }
    throw error;
  }
}
