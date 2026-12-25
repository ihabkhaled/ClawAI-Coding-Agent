import { createHash, randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

import { effortBudget } from '../core/effort-mode';
import { namesRouterMode } from '../core/runtime/runtime-chat-route';
import {
  RUNTIME_START_LONG_PROMPT_CHARACTERS,
  RUNTIME_START_PROMPT_BYTES,
} from '../core/runtime/runtime-chat-route.constants';

import { ChatStreamError } from './chat-service';
import { runtimeChatEnabled } from './runtime-chat';
import { RuntimeRunService } from './runtime-run-service';

import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { RuntimeStartCarriers } from '../core/runtime-start-carriers.types';
import type {
  OneAnswer,
  OneAnswerParts,
  OneAnswerRequest,
  OneAnswerStudio,
} from './runtime-one-answer.types';

const FAILED_EVENTS: ReadonlySet<string> = new Set([
  'run.failed',
  'run.blocked',
  'run.paused',
  'run.cancelled',
]);

const sha = (value: unknown): string =>
  `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;

/**
 * The run start's extra fields, or undefined when this server cannot take a run
 * with no tools, or cannot carry what this question needs.
 */
function carriersFor(
  parts: OneAnswerParts,
  request: OneAnswerRequest,
): RuntimeStartCarriers | undefined {
  const protocol = parts.protocol();
  if (!parts.enabled() || protocol.mode !== 'runtime-v2') return undefined;
  const fields = protocol.descriptor.startFields;
  if (fields?.emptyReadOnlyCatalog !== true || fields.readOnly !== true) return undefined;
  const tooLong =
    fields.longPrompt === true
      ? request.content.length > RUNTIME_START_LONG_PROMPT_CHARACTERS
      : new TextEncoder().encode(request.content).byteLength > RUNTIME_START_PROMPT_BYTES;
  if (tooLong) return undefined;
  if (!namesRouterMode(request.routingMode)) return { readOnly: true };
  return fields.routingMode === true
    ? { readOnly: true, routingMode: request.routingMode }
    : undefined;
}

function failureOf(event: RuntimeEvent): ChatStreamError {
  const reason: unknown = event.payload.reason;
  const record = typeof reason === 'object' && reason !== null ? reason : {};
  const message = 'message' in record && typeof record.message === 'string' ? record.message : '';
  const code = 'code' in record && typeof record.code === 'string' ? record.code : '';
  return new ChatStreamError(
    message.length > 0 ? message : vscode.l10n.t('ClawAI request failed.'),
    code.length > 0 ? { code } : {},
  );
}

async function ask(
  parts: OneAnswerParts,
  request: OneAnswerRequest,
  carriers: RuntimeStartCarriers,
  signal: AbortSignal,
): Promise<string> {
  const epochs = parts.epochs();
  const refuse = (): Promise<never> => Promise.reject(new Error('This run offers no tool.'));
  const runtime = new RuntimeRunService({
    clock: { now: Date.now },
    currentEpochs: () => epochs,
    eventSink: { publishBatch: () => undefined },
    executor: { execute: refuse },
    policy: { evaluate: refuse },
    receiptId: () => `receipt:${randomUUID()}`,
    transport: parts.transport,
  });
  const requestId = randomUUID();
  const receipt = await runtime.start({
    runId: `runtime:${randomUUID()}`,
    turnId: `turn:${randomUUID()}`,
    threadId: request.threadId,
    clientRequestId: requestId,
    idempotencyKey: `request:${requestId}`,
    prompt: request.content,
    carriers,
    manifestHash: sha({}),
    toolCatalogHash: sha([]),
    provider: request.provider ?? 'AUTO',
    model: request.model ?? 'AUTO',
    epochs,
    definitions: [],
    budget: effortBudget('LOW'),
  });
  let answer = '';
  const failures: Error[] = [];
  const endings: string[] = [];
  try {
    await parts.stream.follow(
      receipt.runId,
      runtime,
      {
        onEvent: (event) => {
          if (event.type === 'model.delta' && typeof event.payload.text === 'string') {
            answer += event.payload.text;
          }
          if (FAILED_EVENTS.has(event.type)) failures.push(failureOf(event));
          if (FAILED_EVENTS.has(event.type) || event.type === 'run.completed') {
            endings.push(event.type);
          }
        },
      },
      signal,
    );
  } finally {
    // A run nobody follows any more keeps generating on the user's meter.
    if (endings.length === 0) await runtime.cancel().catch(() => undefined);
  }
  signal.throwIfAborted();
  const [failure] = failures;
  if (failure !== undefined) throw failure;
  if (answer.trim().length === 0) {
    throw new Error(vscode.l10n.t('The model returned an empty answer.'));
  }
  return answer;
}

/**
 * One question, one answer, no tools, as a Runtime V2 run: what the advisor, a
 * summary and a panel question need. Undefined means use the older path. A run
 * that was started never falls back: it may already be billed.
 */
export function runtimeOneAnswer(parts: OneAnswerParts): OneAnswer {
  return async (request, signal) => {
    const carriers = carriersFor(parts, request);
    if (carriers === undefined) return undefined;
    return ask(parts, request, carriers, signal ?? new AbortController().signal);
  };
}

/** The studio's own port, read at call time: it exists before the studio is assembled. */
export function studioOneAnswer(studio: OneAnswerStudio): OneAnswer {
  return (request, signal) =>
    runtimeOneAnswer({
      enabled: runtimeChatEnabled,
      protocol: () => studio.state.snapshot.runtime.protocolSelection,
      transport: studio.transport,
      stream: studio.stream,
      epochs: () => studio.epochs,
    })(request, signal);
}
