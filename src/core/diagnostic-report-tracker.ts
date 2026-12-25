import { failureText, runStepOf } from './diagnostic-report-context';
import {
  DIAGNOSTIC_CODE_PATTERN,
  DIAGNOSTIC_PROVIDER_ATTEMPTS,
  DIAGNOSTIC_PROVIDER_RETRY_CODES,
  DIAGNOSTIC_RETRY_WINDOW_MS,
  DIAGNOSTIC_STALL_CODES,
  MAX_TRACKED_DIAGNOSTIC_RUNS,
  TOOL_ARGUMENTS_INVALID_CODE,
  UNKNOWN_DIAGNOSTIC_CODE,
} from './diagnostic-report-signals.constants';
import { limitRefusal } from './limit-refusal';
import { isRuntimeRunEnded } from './runtime/runtime-event-reducer';
import {
  admitRuntimeInvocation,
  createRuntimeInvocationRegistry,
} from './runtime/runtime-invocation-registry';
import { RuntimeStreamIdleError } from './runtime/runtime-stream-idle';
import { normalizeToolInvocationForAdmission } from './runtime/runtime-tool-normalization';

import type { DiagnosticFailureText } from './diagnostic-report-context.types';
import type {
  DiagnosticCounts,
  DiagnosticFailureKind,
  DiagnosticTrackerDependencies,
  LocalRunEnding,
} from './diagnostic-report-signals.types';
import type { RuntimeRunSnapshot, RuntimeSnapshot } from './runtime/runtime-event-reducer';
import type { RuntimeEvent } from './runtime/runtime-protocol.schemas';
import type { ToolDefinition } from './runtime/runtime-tool-contracts';

const NO_COUNTS: DiagnosticCounts = { runsSucceeded: 0, toolsSucceeded: 0 };

function field(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

/** The code when it has the shape of one, else `UNKNOWN`: free text never passes. */
export function safeDiagnosticCode(value: unknown): string {
  return typeof value === 'string' && DIAGNOSTIC_CODE_PATTERN.test(value)
    ? value
    : UNKNOWN_DIAGNOSTIC_CODE;
}

/** The code of an error thrown out of a run. Its message is never read. */
function thrownCode(error: unknown): string {
  const code = safeDiagnosticCode(field(error, 'refusalCode') ?? field(error, 'code'));
  if (code !== UNKNOWN_DIAGNOSTIC_CODE) return code;
  const status = field(error, 'status');
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
    ? `HTTP_${String(status)}`
    : UNKNOWN_DIAGNOSTIC_CODE;
}

/**
 * Whether a failed call failed because its arguments do not fit the tool.
 *
 * The backend's event says only "failed", so the runtime's own admission check
 * is asked again. The arguments are read here and never kept.
 */
export function toolArgumentsRefused(
  definitions: readonly ToolDefinition[],
  candidate: unknown,
): boolean {
  try {
    const invocation = normalizeToolInvocationForAdmission(candidate);
    const definition = definitions.find(
      ({ name, version }) => name === invocation.toolName && version === invocation.toolVersion,
    );
    if (definition === undefined) return false;
    const registry = createRuntimeInvocationRegistry({
      definitions: [definition],
      epochs: invocation.epochs,
      runId: invocation.runId,
      turnId: invocation.turnId,
    });
    return (
      admitRuntimeInvocation(registry, invocation).rejection?.code === TOOL_ARGUMENTS_INVALID_CODE
    );
  } catch {
    return false;
  }
}

function eventsAfter(run: RuntimeRunSnapshot, sequence: number): readonly RuntimeEvent[] {
  let start = run.timeline.length;
  while (start > 0 && (run.timeline[start - 1]?.sequence ?? -1) > sequence) start -= 1;
  return run.timeline.slice(start);
}

/** The oldest entries go first, so a long session stays bounded. */
function keepNewest(entries: Map<string, number> | Set<string>): void {
  for (const key of entries.keys()) {
    if (entries.size <= MAX_TRACKED_DIAGNOSTIC_RUNS) return;
    entries.delete(key);
  }
}

/**
 * Turns runtime events into typed failures and counts.
 *
 * Reads only what is new, and nothing at all when the runtime has not changed,
 * because it is called on every state change of a streaming answer. A cancel, a
 * refused permission and a used-up plan or credit are answers, not failures, so
 * they are not reported.
 */
export class DiagnosticReportTracker {
  /** The last event sequence read, per run. */
  private readonly seen = new Map<string, number>();
  private readonly ended = new Set<string>();
  private last: RuntimeSnapshot | undefined;
  private counts: DiagnosticCounts = NO_COUNTS;
  private providerFailures = { count: 0, at: 0 };

  /** `baseline` is what happened before the user turned reports on; it is never reported. */
  constructor(
    private readonly dependencies: DiagnosticTrackerDependencies,
    baseline: RuntimeSnapshot,
  ) {
    this.last = baseline;
    for (const run of Object.values(baseline.runs)) this.seen.set(run.runId, run.lastSequence);
  }

  observe(runtime: RuntimeSnapshot): void {
    if (runtime === this.last) return;
    this.last = runtime;
    for (const run of Object.values(runtime.runs)) {
      const prior = this.seen.get(run.runId) ?? -1;
      if (prior >= run.lastSequence) continue;
      this.seen.set(run.runId, run.lastSequence);
      for (const event of eventsAfter(run, prior)) this.event(run, event);
    }
    keepNewest(this.seen);
  }

  localEnding(ending: LocalRunEnding): void {
    if (ending.kind === 'event') {
      if (ending.event.type === 'run.failed') this.failed(ending.event);
      else this.firstEnding(ending.event.runId);
      return;
    }
    // The idle watchdog's error is followed by its own `run.failed` event.
    if (ending.error instanceof RuntimeStreamIdleError) return;
    this.thrown(ending.runId, ending.error);
  }

  /** The numbers since the last call, or undefined when nothing finished. */
  takeCounts(): DiagnosticCounts | undefined {
    const counts = this.counts;
    this.counts = NO_COUNTS;
    return Object.values(counts).some((value) => value > 0) ? counts : undefined;
  }

  private event(run: RuntimeRunSnapshot, event: RuntimeEvent): void {
    if (event.type === 'tool.completed') this.toolCompleted(run, event);
    if (event.type === 'run.failed') this.failed(event);
    if (!isRuntimeRunEnded(event.type) || !this.firstEnding(event.runId)) return;
    if (event.type !== 'run.completed') return;
    this.providerFailures = { count: 0, at: 0 };
    this.add('runsSucceeded');
  }

  private toolCompleted(run: RuntimeRunSnapshot, event: RuntimeEvent): void {
    const { invocationId, status } = event.payload;
    if (status === 'succeeded') this.add('toolsSucceeded');
    if (status !== 'failed' && status !== 'timed-out') return;
    const requested = run.timeline.find(
      (candidate) =>
        candidate.type === 'tool.requested' && candidate.payload.invocationId === invocationId,
    );
    const definitions = this.dependencies.definitions();
    if (!toolArgumentsRefused(definitions, requested?.payload.invocation)) return;
    const toolName = definitions.find(({ name }) => name === requested?.payload.toolName)?.name;
    this.dependencies.onFailure({
      kind: 'tool-arguments-invalid',
      code: TOOL_ARGUMENTS_INVALID_CODE,
      ...(toolName === undefined ? {} : { toolName }),
      attempt: 1,
      retryable: true,
      text: failureText({ error: undefined, step: 'tool-admission' }),
    });
  }

  private failed(event: RuntimeEvent): void {
    if (!this.firstEnding(event.runId)) return;
    const code = safeDiagnosticCode(field(event.payload.reason, 'code'));
    if (limitRefusal(code) !== undefined) return;
    const text = this.textFor(event.runId, undefined);
    if (DIAGNOSTIC_PROVIDER_RETRY_CODES.includes(code)) {
      this.providerFailed(code, text);
      return;
    }
    const kind: DiagnosticFailureKind = DIAGNOSTIC_STALL_CODES.includes(code)
      ? 'run-stalled'
      : 'run-failed';
    this.dependencies.onFailure({ kind, code, attempt: 1, retryable: false, text });
  }

  /** The editor tries the same task again by itself, so the last try is the exhausted one. */
  private providerFailed(code: string, text: DiagnosticFailureText): void {
    const now = this.dependencies.now();
    const recent = now - this.providerFailures.at <= DIAGNOSTIC_RETRY_WINDOW_MS;
    const attempt = (recent ? this.providerFailures.count : 0) + 1;
    const exhausted = attempt >= DIAGNOSTIC_PROVIDER_ATTEMPTS;
    this.providerFailures = { count: exhausted ? 0 : attempt, at: now };
    this.dependencies.onFailure({
      kind: exhausted ? 'retries-exhausted' : 'run-failed',
      code,
      attempt,
      retryable: !exhausted,
      text,
    });
  }

  private thrown(runId: string | undefined, error: unknown): void {
    if (runId !== undefined && !this.firstEnding(runId)) return;
    const code = thrownCode(error);
    if (limitRefusal(code) !== undefined) return;
    // A retryable failure reaches here only after the client spent its own retries.
    const exhausted = field(error, 'retryable') === true;
    this.dependencies.onFailure({
      kind: exhausted ? 'retries-exhausted' : 'run-failed',
      code,
      attempt: 1,
      retryable: false,
      text: this.textFor(runId, error),
    });
  }

  private textFor(runId: string | undefined, error: unknown): DiagnosticFailureText {
    const run = runId === undefined ? undefined : this.last?.runs[runId];
    const { bundlePath } = this.dependencies;
    return failureText({ error, step: runStepOf(run), bundlePath });
  }

  private firstEnding(runId: string): boolean {
    if (this.ended.has(runId)) return false;
    this.ended.add(runId);
    keepNewest(this.ended);
    return true;
  }

  private add(name: keyof DiagnosticCounts): void {
    this.counts = { ...this.counts, [name]: this.counts[name] + 1 };
  }
}
