import { describe, expect, it, vi } from 'vitest';

import {
  REPEAT_BLOCK_AT,
  REPEAT_ESCALATE_AT,
  REPEAT_STUCK_AT,
  REPEAT_WINDOW,
} from '../../src/core/repetition-guard.constants';
import {
  createRuntimeNoProgressWatch,
  failureFingerprint,
  isRefusalMessage,
  normalizeFailureMessage,
} from '../../src/core/runtime/runtime-no-progress';
import {
  NO_PROGRESS_ESCALATE_AT,
  NO_PROGRESS_NUDGE_AT,
  NO_PROGRESS_RECOVERY_BUDGET,
  NO_PROGRESS_STUCK_AT,
  NO_PROGRESS_WINDOW,
} from '../../src/core/runtime/runtime-no-progress.constants';

import type { RepetitionCall } from '../../src/core/repetition-guard.types';
import type { RuntimeFailure } from '../../src/core/runtime/runtime-no-progress.types';

const call = (path: string, toolName = 'workspace.files'): RepetitionCall => ({
  toolName,
  operation: 'patch',
  arguments: { path },
});
const broken: RuntimeFailure = {
  code: 'TOOL_EXECUTION_FAILED',
  message: 'The trusted tool executor failed: the patch context did not match',
};

function watch() {
  const onStuck = vi.fn();
  return { onStuck, subject: createRuntimeNoProgressWatch({ onStuck }) };
}

/** `count` failures with one cause, each from a different call. */
function failTimes(
  subject: ReturnType<typeof watch>['subject'],
  count: number,
  failure: RuntimeFailure = broken,
  guarded = true,
): (string | undefined)[] {
  return Array.from({ length: count }, (_, index) =>
    subject.failed(call(`src/file-${String(index)}.ts`), failure, guarded),
  );
}

describe('normalizeFailureMessage', () => {
  it.each([
    [
      'timestamps',
      'lock held since 2026-11-29T10:15:02.113Z',
      'lock held since 2026-11-30T23:59:59+02:00',
    ],
    ['clock times', 'at 10:15:02 the server closed', 'at 23:01:44 the server closed'],
    [
      'UUIDs',
      'session 3f2b8c1e-9a4d-4c7e-8b11-0a2f6d9e5c33 is gone',
      'session 91c0aa12-1111-4222-8333-abcdefabcdef is gone',
    ],
    [
      'prefixed runtime ids',
      'invocation inv_01JZZZZZZZZZZZZZZZZZZZZZ01 refused input',
      'invocation inv_01K33333333333333333333333 refused input',
    ],
    ['hashes', 'object 9fceb02d0ae598e95dc970b74767f19372d61af8 missing', 'object 1a2b3c4 missing'],
    ['durations', 'no answer after 5023 ms', 'no answer after 12.4s'],
    ['process ids', 'killed pid 4121', 'killed pid=998'],
    [
      'temp directories',
      'cannot open /tmp/claw-a8Kd02/out.json',
      'cannot open /tmp/claw-Qz71pp/out.json',
    ],
    [
      'Windows temp directories',
      'cannot open C:\\Users\\x\\AppData\\Local\\Temp\\run-77\\out.json',
      'cannot open C:\\Users\\x\\AppData\\Local\\Temp\\run-91\\out.json',
    ],
    ['made-up path parts', 'missing dist/chunk-8f3k2a.js', 'missing dist/chunk-q9Z4mB1.js'],
    [
      'macOS temp directories',
      'cannot open /var/folders/ab/cd9/T/build-QwErTy/out.json',
      'cannot open /var/folders/ab/cd9/T/build-ZxCvBn/out.json',
    ],
  ])('treats two messages that differ only in %s as one cause', (_label, left, right) => {
    expect(normalizeFailureMessage(left)).toBe(normalizeFailureMessage(right));
  });

  it.each([
    ['different files', 'File not found: src/a.ts', 'File not found: src/b.ts'],
    ['different numbered files', 'File not found: page1.ts', 'File not found: page2.ts'],
    ['different exit codes', 'process exited with code 1', 'process exited with code 2'],
    ['different temp files', 'cannot open /tmp/x1/out.json', 'cannot open /tmp/x1/other.json'],
    [
      'source folders named t',
      'cannot open src/t/auth/index.ts',
      'cannot open src/t/cart/index.ts',
    ],
    ['different reasons', 'the patch context did not match', 'the file hash is stale'],
  ])('keeps %s apart', (_label, left, right) => {
    expect(normalizeFailureMessage(left)).not.toBe(normalizeFailureMessage(right));
  });

  it('is bounded however long the executor output is', () => {
    expect(normalizeFailureMessage('word '.repeat(5_000)).length).toBeLessThanOrEqual(500);
  });

  it('keys a fingerprint on the tool and the error code as well as the message', () => {
    const base = failureFingerprint('workspace.files', broken);
    expect(failureFingerprint('workspace.git', broken)).not.toBe(base);
    expect(
      failureFingerprint('workspace.files', { ...broken, code: 'TOOL_OUTPUT_INVALID' }),
    ).not.toBe(base);
    expect(failureFingerprint('workspace.files', { ...broken })).toBe(base);
  });
});

describe('isRefusalMessage', () => {
  it.each([
    'Commit was not approved after staged-diff review',
    'Database write was not approved',
    'Workspace context access was not approved.',
    'Sub-agent tool is denied',
    'EACCES: permission denied, scandir /workspace',
    'EPERM: operation not permitted, unlink x',
    'ClawAI command execution was cancelled.',
    'The user declined the question.',
    'This operation was aborted',
    'Git write operations run repository hooks and need a trusted workspace.',
    'Workspace trust changed before commit',
    'The requested filesystem root is not approved',
  ])('reads %s as a refusal or a cancellation', (message) => {
    expect(isRefusalMessage(message)).toBe(true);
  });

  it.each([
    'connect ECONNREFUSED 127.0.0.1:3000',
    'Connection to the gateway was refused',
    'VS Code rejected the file transaction',
    'Tool arguments $.content is not allowed',
    'the patch context did not match',
  ])('reads %s as an ordinary failure', (message) => {
    expect(isRefusalMessage(message)).toBe(false);
  });
});

describe('no-progress thresholds', () => {
  it('are never stricter than the identical-call guard', () => {
    expect(NO_PROGRESS_NUDGE_AT).toBeGreaterThan(REPEAT_BLOCK_AT);
    expect(NO_PROGRESS_ESCALATE_AT).toBeGreaterThan(REPEAT_ESCALATE_AT);
    expect(NO_PROGRESS_STUCK_AT).toBeGreaterThan(REPEAT_STUCK_AT);
    expect(NO_PROGRESS_WINDOW).toBeGreaterThanOrEqual(REPEAT_WINDOW);
    // One streak alone ends by the stuck count, never early by the budget.
    expect(NO_PROGRESS_RECOVERY_BUDGET).toBeGreaterThan(NO_PROGRESS_STUCK_AT);
  });
});

describe('createRuntimeNoProgressWatch', () => {
  it('says nothing below the nudge count, then tells the model to change strategy', () => {
    const { subject, onStuck } = watch();
    const notes = failTimes(subject, NO_PROGRESS_NUDGE_AT);

    expect(notes.slice(0, -1).every((note) => note === undefined)).toBe(true);
    expect(notes.at(-1)).toMatch(/change strategy/iu);
    expect(onStuck).not.toHaveBeenCalled();
  });

  it('gets blunter before it stops anything, and stops only at the stuck count', () => {
    const { subject, onStuck } = watch();
    const notes = failTimes(subject, NO_PROGRESS_STUCK_AT - 1);

    expect(notes[NO_PROGRESS_ESCALATE_AT - 1]).toMatch(/stop retrying/iu);
    expect(onStuck).not.toHaveBeenCalled();

    subject.failed(call('src/last.ts'), broken, true);

    expect(onStuck).toHaveBeenCalledTimes(1);
    expect(onStuck).toHaveBeenCalledWith({
      tool: 'workspace.files',
      operation: 'patch',
      times: NO_PROGRESS_STUCK_AT,
      target: 'src/last.ts',
    });
  });

  it('declares stuck only once', () => {
    const { subject, onStuck } = watch();
    failTimes(subject, NO_PROGRESS_STUCK_AT + 3);

    expect(onStuck).toHaveBeenCalledTimes(1);
  });

  it('does not mix up different causes', () => {
    const { subject, onStuck } = watch();
    const notes = Array.from({ length: 30 }, (_, index) =>
      subject.failed(
        call('src/a.ts'),
        { ...broken, message: `missing export number ${String(index)}` },
        true,
      ),
    );

    expect(notes.every((note) => note === undefined)).toBe(true);
    expect(onStuck).not.toHaveBeenCalled();
  });

  it('starts over after a successful change', () => {
    const { subject } = watch();
    failTimes(subject, NO_PROGRESS_NUDGE_AT - 1);
    subject.succeeded('change');

    expect(failTimes(subject, NO_PROGRESS_NUDGE_AT - 1).every((note) => note === undefined)).toBe(
      true,
    );
  });

  it.each(['read', 'note'] as const)('does not start over after a successful %s', (kind) => {
    const { subject } = watch();
    failTimes(subject, NO_PROGRESS_NUDGE_AT - 1);
    subject.succeeded(kind);

    expect(failTimes(subject, 1)[0]).toMatch(/change strategy/iu);
  });

  it('forgets a failure that left the window of recent calls', () => {
    const { subject } = watch();
    failTimes(subject, NO_PROGRESS_NUDGE_AT - 1);
    for (let index = 0; index < NO_PROGRESS_WINDOW; index += 1) subject.succeeded('read');

    expect(failTimes(subject, 1)[0]).toBeUndefined();
  });

  it('never counts a refusal or a cancellation, however often it comes back', () => {
    const { subject, onStuck } = watch();
    const notes = failTimes(subject, NO_PROGRESS_STUCK_AT * 3, {
      code: 'TOOL_EXECUTION_FAILED',
      message: 'The trusted tool executor failed: Commit was not approved after staged-diff review',
    });

    expect(notes.every((note) => note === undefined)).toBe(true);
    expect(onStuck).not.toHaveBeenCalled();
  });

  it('counts rejected arguments even when the schema message names a permission field', () => {
    const { subject } = watch();
    const notes = failTimes(subject, NO_PROGRESS_NUDGE_AT, {
      code: 'TOOL_ARGUMENTS_INVALID',
      message: 'Tool arguments $.permission is not allowed',
    });

    expect(notes.at(-1)).toMatch(/change strategy/iu);
  });

  it('advises a polled tool but never ends the run over it', () => {
    const { subject, onStuck } = watch();
    const notes = failTimes(subject, NO_PROGRESS_STUCK_AT * 4, broken, false);

    expect(notes.at(-1)).toMatch(/stop retrying/iu);
    expect(onStuck).not.toHaveBeenCalled();
  });

  it('ends the run when the recovery budget is spent, which progress never refills', () => {
    const { subject, onStuck } = watch();
    const advisedPerStreak = NO_PROGRESS_STUCK_AT - NO_PROGRESS_NUDGE_AT;
    let advised = 0;
    // Streaks that each stop one short of stuck, with a real change in between.
    while (advised + advisedPerStreak <= NO_PROGRESS_RECOVERY_BUDGET) {
      failTimes(subject, NO_PROGRESS_STUCK_AT - 1);
      advised += advisedPerStreak;
      subject.succeeded('change');
    }
    const left = NO_PROGRESS_RECOVERY_BUDGET - advised;
    failTimes(subject, NO_PROGRESS_NUDGE_AT - 1 + left);
    expect(onStuck).not.toHaveBeenCalled();

    failTimes(subject, 1);

    expect(onStuck).toHaveBeenCalledTimes(1);
  });
});
