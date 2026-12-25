import { describe, expect, it } from 'vitest';

import {
  errorClassOf,
  failureText,
  ownFrames,
  runStepOf,
} from '../../src/core/diagnostic-report-context';
import { buildDiagnosticEvent } from '../../src/core/diagnostic-report-event';
import { DiagnosticReportTracker } from '../../src/core/diagnostic-report-tracker';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';

import type { DiagnosticEvent } from '../../src/core/diagnostic-report-event.types';
import type { DiagnosticFailure } from '../../src/core/diagnostic-report-signals.types';

const OWN = 'C:\\Users\\Sam Doe\\.vscode\\extensions\\claw.agent-1.154.0\\dist\\extension.js';
const POSIX_OWN = '/home/sam/.vscode/extensions/claw.agent-1.154.0/dist/extension.js';
// Built from parts so no key-shaped literal is committed.
const KEY = ['ghp', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'].join('_');
const PROMPT = 'please summarise my salary spreadsheet';
const USER_PATH = 'C:\\Users\\Sam Doe\\secret-project\\plan.md';

const HOSTILE_STACK_LINES = [
  `    at RuntimeRunService.start (${OWN}:120:17)`,
  `    at async Tracker.observe (${OWN}:88:5)`,
  `    at userFrame (${USER_PATH}:1:1)`,
  '    at Object.activate (C:\\Users\\Sam Doe\\.vscode\\extensions\\other.ext-1.0.0\\dist\\extension.js:5:5)',
  '    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
  `    at ${PROMPT} (${OWN}:1:1)`,
  `    at obj.${KEY} (${OWN}:2:2)`,
  `    at C:\\Users\\Sam (${OWN}:3:3)`,
  `    at Object.run [as salary spreadsheet] (${OWN}:4:4)`,
  `    at <anonymous> (${OWN}:6:6)`,
  `    at ${OWN}:7:7`,
  `    at eval (eval at loadUserScript (${OWN}:8:8), <anonymous>:1:1)`,
  `    at ${'a'.repeat(90)} (${OWN}:9:9)`,
];

function hostileError(): TypeError {
  const message = `${PROMPT} ${USER_PATH} ${KEY}\n    at stolenFromMessage (${OWN}:999:9)`;
  const error = new TypeError(message);
  error.stack = [`TypeError: ${message}`, ...HOSTILE_STACK_LINES].join('\n');
  return error;
}

function sentFor(error: unknown): DiagnosticEvent | undefined {
  const failures: DiagnosticFailure[] = [];
  const tracker = new DiagnosticReportTracker(
    {
      definitions: () => [],
      now: () => 0,
      bundlePath: OWN,
      onFailure: (failure) => failures.push(failure),
    },
    createRuntimeSnapshot(),
  );
  tracker.localEnding({ kind: 'thrown', runId: undefined, error });
  const failure = failures[0];
  return failure === undefined
    ? undefined
    : buildDiagnosticEvent(
        { kind: 'failure', failure },
        {
          eventId: '11111111-1111-4111-8111-111111111111',
          observedAt: '2026-12-25T10:00:00.000Z',
          sequence: 0,
          extensionVersion: '1.154.0',
          platform: 'win32',
        },
      );
}

describe('what a failed run adds to its report', () => {
  it('sends the class, the step and only our own frames', () => {
    const event = sentFor(hostileError());
    expect(event?.message).toBe('class=TypeError step=start');
    expect(event?.log_tail).toBe('at RuntimeRunService.start 120:17\nat Tracker.observe 88:5');
    // Under any other category the server throws the frames away.
    expect(event?.consent_category).toBe('DIAGNOSTICS_WITH_LOG_TAIL');
    expect(event?.stack_fingerprint).toMatch(/^[\da-f]{64}$/u);
    expect(event).not.toHaveProperty('run_id');
  });

  it('carries no path, prompt, key, foreign frame or crafted name', () => {
    const sent = JSON.stringify(sentFor(hostileError()));
    const absent = [
      'Sam',
      'Users',
      'secret-project',
      'plan.md',
      'salary',
      'summarise',
      KEY,
      'ghp_',
      'stolenFromMessage',
      'userFrame',
      'other.ext',
      'activate',
      'processTicks',
      'node:',
      'loadUserScript',
      'dist',
      'extension.js',
      'aaaaaaaaaa',
    ];
    for (const text of absent) expect(sent).not.toContain(text);
  });

  it('gives the same fingerprint when only the lines moved', () => {
    const at = (line: number): string => {
      const error = new Error('x');
      error.stack = `Error: x\n    at Store.save (${POSIX_OWN}:${String(line)}:1)`;
      return failureText({ error, step: 'stream', bundlePath: POSIX_OWN }).stack_fingerprint ?? '';
    };
    expect(at(10)).toBe(at(900));
  });

  it('drops every frame when the message cannot be cut off the stack', () => {
    const error = new Error('first');
    error.stack = `Error: at x\n    at Store.save (${OWN}:1:1)`;
    error.message = 'changed later';
    expect(ownFrames(error, OWN)).toEqual([]);
  });

  it('keeps at most eight frames and reads a file address', () => {
    const own = 'file:///home/sam/ext/dist/headless.mjs';
    const error = new Error('x');
    error.stack = [
      'Error: x',
      ...Array.from({ length: 20 }, () => `    at Loop.step (${own}:1:1)`),
    ].join('\n');
    expect(ownFrames(error, own)).toHaveLength(8);
  });

  it('names a class only from the fixed list', () => {
    class SamsSalaryError extends Error {}
    expect(errorClassOf(new SamsSalaryError('x'))).toBe('Other');
    expect(errorClassOf(new RangeError('x'))).toBe('RangeError');
    expect(errorClassOf('a string')).toBe('Other');
    expect(errorClassOf({ constructor: { name: 'TypeError' } })).toBe('Other');
  });

  it('adds no log or fingerprint without a frame of ours', () => {
    expect(failureText({ error: undefined, step: 'finish' })).toEqual({
      message: 'class=Other step=finish',
    });
  });

  it('knows the step a run had reached', () => {
    const run = (...types: [string, string?][]) =>
      ({
        timeline: types.map(([type, invocationId]) => ({ type, payload: { invocationId } })),
      }) as unknown as Parameters<typeof runStepOf>[0];
    expect(runStepOf(undefined)).toBe('start');
    expect(runStepOf(run(['run.started']))).toBe('start');
    expect(runStepOf(run(['run.started'], ['model.delta'], ['run.failed']))).toBe('stream');
    expect(runStepOf(run(['tool.requested', 'a'], ['run.failed']))).toBe('tool-run');
    expect(runStepOf(run(['tool.requested', 'a'], ['tool.completed', 'a']))).toBe('result-post');
    expect(runStepOf(run(['run.completed']))).toBe('finish');
  });
});
