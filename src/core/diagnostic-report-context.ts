import { createHash } from 'node:crypto';

import {
  DIAGNOSTIC_ERROR_CLASSES,
  DIAGNOSTIC_FRAME_NAME_PATTERN,
  DIAGNOSTIC_RANDOM_PART_PATTERN,
  MAX_DIAGNOSTIC_FRAMES,
  STACK_LINE_PATTERN,
  STACK_LOCATION_PATTERN,
} from './diagnostic-report-context.constants';
import { redactText } from './redaction';
import { isRuntimeRunEnded } from './runtime/runtime-event-reducer';

import type {
  DiagnosticErrorClass,
  DiagnosticFailureContext,
  DiagnosticFailureText,
  DiagnosticFrame,
  DiagnosticRunStep,
} from './diagnostic-report-context.types';
import type { RuntimeRunSnapshot } from './runtime/runtime-event-reducer';

/** The file this code runs from. Bundled, that is the extension's one script. */
const OWN_BUNDLE = STACK_LOCATION_PATTERN.exec(new Error('where').stack ?? '')?.[1];

/** The class of a real error when it is on the fixed list, else `Other`. */
export function errorClassOf(error: unknown): DiagnosticErrorClass {
  if (!(error instanceof Error)) return 'Other';
  // The class first: a subclass of ours that is not listed must not pass as `Error`.
  const named = error.constructor.name;
  const platform = error.name === 'Error' ? undefined : error.name;
  return (
    DIAGNOSTIC_ERROR_CLASSES.find((known) => known === named) ??
    DIAGNOSTIC_ERROR_CLASSES.find((known) => known === platform) ??
    'Other'
  );
}

function safeName(name: string): boolean {
  return (
    DIAGNOSTIC_FRAME_NAME_PATTERN.test(name) &&
    redactText(name) === name &&
    !name.split('.').some((part) => DIAGNOSTIC_RANDOM_PART_PATTERN.test(part))
  );
}

/** The stack after its message, which is free text and may itself look like frames. */
function framesText(error: Error): string {
  const stack = error.stack ?? '';
  if (error.message.length === 0) return stack;
  const at = stack.indexOf(error.message);
  return at < 0 ? '' : stack.slice(at + error.message.length);
}

/**
 * The frames inside our own bundle, outermost last. A location is compared
 * whole, because another extension also ships a `dist/extension.js`.
 */
export function ownFrames(error: unknown, bundlePath = OWN_BUNDLE): readonly DiagnosticFrame[] {
  if (!(error instanceof Error) || bundlePath === undefined) return [];
  const frames: DiagnosticFrame[] = [];
  for (const line of framesText(error).split('\n')) {
    const [, name, location, row, column] = STACK_LINE_PATTERN.exec(line) ?? [];
    if (location !== bundlePath || name === undefined || !safeName(name)) continue;
    frames.push({ name, position: `${String(row)}:${String(column)}` });
    if (frames.length === MAX_DIAGNOSTIC_FRAMES) break;
  }
  return frames;
}

/** How far a run got, read from the types of its events only. */
export function runStepOf(run: RuntimeRunSnapshot | undefined): DiagnosticRunStep {
  const timeline = run?.timeline ?? [];
  const done = new Set(
    timeline.flatMap((event) =>
      event.type === 'tool.completed' ? [event.payload.invocationId] : [],
    ),
  );
  const pending = timeline.some(
    (event) => event.type === 'tool.requested' && !done.has(event.payload.invocationId),
  );
  if (pending) return 'tool-run';
  const last = [...timeline]
    .reverse()
    .find((event) => event.type === 'run.completed' || !isRuntimeRunEnded(event.type));
  if (last === undefined || last.type.startsWith('run.')) {
    return last?.type === 'run.completed' ? 'finish' : 'start';
  }
  return last.type === 'tool.completed' ? 'result-post' : 'stream';
}

/**
 * The only words a failed run adds to its report: two values from fixed lists
 * and our own function names with line numbers. The fingerprint leaves the
 * numbers out, so one fault stays one group across releases.
 */
export function failureText(context: DiagnosticFailureContext): DiagnosticFailureText {
  const message = `class=${errorClassOf(context.error)} step=${context.step}`;
  const frames = ownFrames(context.error, context.bundlePath);
  if (frames.length === 0) return { message };
  return {
    message,
    log_tail: frames.map(({ name, position }) => `at ${name} ${position}`).join('\n'),
    stack_fingerprint: createHash('sha256')
      .update(frames.map(({ name }) => name).join('\n'))
      .digest('hex'),
  };
}
