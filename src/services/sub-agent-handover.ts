import { EMPTY_ANSWER_MESSAGE } from '../core/empty-answer.constants';
import { namesRouterMode } from '../core/runtime/runtime-chat-route';
import { webText } from '../core/web-text';

import type { RoutingMode } from '../core/configuration';
import type { ModelCatalogEntry } from '../core/model-catalog';
import type { SubAgentOutcome } from '../core/multi-agent-dag';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { RuntimeStartCarriers } from '../core/runtime-start-carriers.types';
import type { RuntimeStudioInput } from './runtime-studio.types';

/** What passes between a parent run and its sub-agents: the model down, the answer back. */

export interface ParentRoute {
  readonly routingMode: RoutingMode;
  /** `AUTO` with `AUTO` when no model was picked, so the router chooses. */
  readonly provider: string;
  readonly model: string;
  /** A resumed run whose journal never said: no child may be started on a guess. */
  readonly unknown?: true;
}

export const AUTOMATIC_ROUTE: ParentRoute = {
  routingMode: 'AUTO',
  provider: 'AUTO',
  model: 'AUTO',
};

/** What is known about a sub-agent's run when it ends. */
export interface SubAgentEnding {
  readonly status: SubAgentOutcome['status'];
  readonly blocker?: string | undefined;
  readonly refused?: boolean | undefined;
  readonly toolCalls: number;
  readonly changedPaths: ReadonlySet<string>;
  readonly artifacts: ReadonlySet<string>;
  readonly findings: readonly unknown[];
}

/** What the server and the user are asked about a router mode. */
export interface RouterModePort {
  readonly taken: () => boolean;
  readonly refusal: () => string;
  readonly unknown: () => string;
}

const UNKNOWN_ROUTE = 'The routing of this run is not known';

/** The route a run start was sent with, kept in the journal so a resume knows it. */
export function startedRoutingMode(start: {
  readonly provider: string;
  readonly carriers?: Pick<RuntimeStartCarriers, 'routingMode'> | undefined;
}): RoutingMode {
  return start.provider === 'AUTO' ? (start.carriers?.routingMode ?? 'AUTO') : 'MANUAL_MODEL';
}

/** What the journal says about a resumed run's route, as its request says it. */
export function resumedRoute(start: {
  readonly provider: string;
  readonly model: string;
  readonly routingMode?: RoutingMode | undefined;
}): Pick<RuntimeStudioInput, 'provider' | 'model' | 'carriers' | 'routeUnknown'> {
  const { provider, model, routingMode } = start;
  if (provider !== 'AUTO' && model !== 'AUTO') return { provider, model };
  if (routingMode === undefined || routingMode === 'MANUAL_MODEL') return { routeUnknown: true };
  return namesRouterMode(routingMode) ? { carriers: { routingMode } } : {};
}

/**
 * The child's run start fields. The server reads the router mode from the start
 * and routes AUTO without it, so a server that cannot take the mode gets no
 * child at all.
 */
export function startCarriersFor(
  { routingMode, unknown }: ParentRoute,
  ports: {
    readonly parentResearch?: () =>
      Pick<RuntimeStartCarriers, 'parentThreadId' | 'researchMode'> | undefined;
    readonly routerMode?: RouterModePort | undefined;
  },
): { readonly carriers?: RuntimeStartCarriers } | { readonly refusal: string } {
  const research = ports.parentResearch?.();
  const { routerMode } = ports;
  if (unknown === true) return { refusal: routerMode?.unknown() ?? UNKNOWN_ROUTE };
  if (!namesRouterMode(routingMode)) {
    return research === undefined ? {} : { carriers: research };
  }
  if (routerMode?.taken() !== true) {
    return { refusal: routerMode?.refusal() ?? 'The routing mode cannot be kept' };
  }
  return { carriers: { ...research, routingMode } };
}

/** A tool or the server's own web search put text from outside in front of the child. */
export function readOutsideText(
  runId: string,
  threadId: string,
  research: Pick<RuntimeStartCarriers, 'researchMode'> | undefined,
): boolean {
  return research?.researchMode !== undefined || webText.holds(runId, threadId);
}

/** What a finished child hands back beside its counts. */
export function handedBack(
  answer: string,
  status: SubAgentOutcome['status'],
  readOutsideText: boolean,
): Pick<SubAgentOutcome, 'answer' | 'answerPartial' | 'outsideText'> {
  return {
    ...(answer === '' ? {} : { answer }),
    ...(answer === '' || status === 'succeeded' ? {} : { answerPartial: true }),
    ...(readOutsideText ? { outsideText: true } : {}),
  };
}

/**
 * How a sub-agent's run ended. `failed` is retried by the coordinator, so a
 * refusal that left the task unfinished is reported as `blocked`, which never is.
 * No words and no work is not a success: dependents must not start on nothing.
 */
export function subAgentVerdict(
  telemetry: SubAgentEnding,
  answer: string,
): Pick<SubAgentOutcome, 'status' | 'blocker'> {
  if (telemetry.status === 'succeeded' && didNothing(telemetry, answer)) {
    return { status: 'failed', blocker: EMPTY_ANSWER_MESSAGE };
  }
  const refused = telemetry.refused === true && telemetry.status === 'failed';
  const blocker =
    telemetry.blocker ?? (refused ? 'A tool call was denied, so the task stopped' : undefined);
  return {
    status: refused ? 'blocked' : telemetry.status,
    ...(blocker === undefined ? {} : { blocker }),
  };
}

function didNothing(telemetry: SubAgentEnding, answer: string): boolean {
  return (
    answer.trim() === '' &&
    telemetry.toolCalls === 0 &&
    telemetry.changedPaths.size === 0 &&
    telemetry.artifacts.size === 0 &&
    telemetry.findings.length === 0
  );
}

/** Only local-only is as strict as anything an unknown run could have been on. */
function unknownRoute(composer: RoutingMode): ParentRoute {
  return composer === 'LOCAL_ONLY'
    ? { routingMode: composer, provider: 'AUTO', model: 'AUTO' }
    : { ...AUTOMATIC_ROUTE, unknown: true };
}

/**
 * How the user chose to route the work that is delegating: their model, or
 * their router mode. A running request says both itself, whatever the composer
 * shows by now; a command with no run of its own takes the pick in the composer.
 */
export function parentRoute(
  running:
    | {
        readonly provider?: string;
        readonly model?: string;
        readonly carriers?: Pick<RuntimeStartCarriers, 'routingMode'>;
        readonly routeUnknown?: boolean;
      }
    | undefined,
  snapshot: {
    readonly routingMode: RoutingMode;
    readonly selectedModel: string;
    readonly models: readonly ModelCatalogEntry[];
  },
): ParentRoute {
  const picked =
    running ??
    (snapshot.routingMode === 'MANUAL_MODEL'
      ? snapshot.models.find((model) => model.key === snapshot.selectedModel)
      : undefined);
  const { provider, model } = picked ?? {};
  if (provider !== undefined && model !== undefined) {
    return { routingMode: 'MANUAL_MODEL', provider, model };
  }
  if (running?.routeUnknown === true) return unknownRoute(snapshot.routingMode);
  const composer = snapshot.routingMode === 'MANUAL_MODEL' ? 'AUTO' : snapshot.routingMode;
  const routingMode = running === undefined ? composer : (running.carriers?.routingMode ?? 'AUTO');
  return { routingMode, provider: 'AUTO', model: 'AUTO' };
}

/** The child's words since its last tool call, which is its answer once it stops. */
export function answerCollector(): {
  take: (event: Pick<RuntimeEvent, 'type' | 'payload'>) => void;
  text: () => string;
} {
  let answer = '';
  let toolAsked = false;
  return {
    take: (event) => {
      if (event.type === 'tool.requested') toolAsked = true;
      const { text } = event.payload;
      if (event.type !== 'model.delta' || typeof text !== 'string') return;
      // Replaced only by new words, so a run cut short after a tool keeps what it said.
      answer = toolAsked ? text : answer + text;
      toolAsked = false;
    },
    text: () => answer,
  };
}

function jsonBytes(text: string): number {
  return Buffer.byteLength(JSON.stringify(text));
}

/** The start and the end of a long text, never half a character, with the cut named. */
function cut(text: string, share: number): string {
  let keep = Math.floor((text.length * share) / jsonBytes(text));
  for (;;) {
    const end = Math.floor(keep * 0.4);
    const head = text.slice(0, keep - end).replace(/[\uD800-\uDBFF]$/u, '');
    const tail = end === 0 ? '' : text.slice(-end).replace(/^[\uDC00-\uDFFF]/u, '');
    const note = `\n[ClawAI cut this answer here: ${String(head.length + tail.length)} of ${String(
      text.length,
    )} characters kept, to fit the result limit.]\n`;
    const shortened = `${head}${note}${tail}`;
    if (keep === 0 || jsonBytes(shortened) <= share) return shortened;
    keep = Math.floor(keep * 0.9);
  }
}

/**
 * Makes the children's answers fit the parent's tool result limit. A result over
 * that limit is dropped whole, so they share a quarter of it, shortest first:
 * what a short answer leaves over goes to the longer ones.
 */
export function fitAnswers(
  outcomes: readonly SubAgentOutcome[],
  resultBytes: number,
): SubAgentOutcome[] {
  let room = Math.floor(resultBytes / 4);
  const fitted = [...outcomes];
  const waiting = outcomes
    .map((outcome, index) => ({ index, bytes: jsonBytes(outcome.answer ?? '') }))
    .sort((left, right) => left.bytes - right.bytes);
  for (const [position, { index, bytes }] of waiting.entries()) {
    const share = Math.floor(room / (waiting.length - position));
    room -= Math.min(bytes, share);
    const outcome = fitted[index];
    if (outcome?.answer === undefined || bytes <= share) continue;
    fitted[index] = { ...outcome, answer: cut(outcome.answer, share), answerCut: true };
  }
  return fitted;
}

// The nested runtime's own `run.failed` event carries the real reason (code +
// message), but this executor's report to the user only ever showed the
// generic "Nested runtime failed" — every distinct failure looked identical,
// with nothing to act on. This surfaces what the nested runtime actually said.
export function describeSubAgentFailure(payload: Record<string, unknown>): string {
  const reason = payload.reason;
  if (reason === null || typeof reason !== 'object') return 'Nested runtime failed';
  const record = reason as Record<string, unknown>;
  const code = typeof record.code === 'string' ? record.code : '';
  const message = typeof record.message === 'string' ? record.message : '';
  if (code.length === 0 && message.length === 0) return 'Nested runtime failed';
  if (message.length === 0) return `Nested runtime failed: ${code}`;
  if (code.length === 0) return `Nested runtime failed: ${message}`;
  return `Nested runtime failed: ${message} (${code})`;
}
