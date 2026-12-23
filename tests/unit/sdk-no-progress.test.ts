import { describe, expect, it } from 'vitest';

import {
  NO_PROGRESS_NUDGE_AT,
  NO_PROGRESS_STUCK_AT,
} from '../../src/core/runtime/runtime-no-progress.constants';
import { createRepetitionGuard } from '../../src/sdk/repetition-guard';
import { describeStuck } from '../../src/sdk/repetition-guard-result';

import type { StuckInfo } from '../../src/core/repetition-guard.types';

/** Every call fails with `message`, except one whose arguments say `ok`. */
function setup(message: string) {
  const stuck: StuckInfo[] = [];
  const guard = createRepetitionGuard({ onStuck: (info) => stuck.push(info) });
  const original = new Error(message);
  const toolkit = guard.guard({
    definitions: [],
    execute: (call) => {
      if (call.arguments.ok === true) return { ok: true };
      throw original;
    },
  });
  /** What the model is shown for one more call, on a file no other call used. */
  const failure = async (index: number, toolName = 'workspace.file'): Promise<unknown> => {
    try {
      await toolkit.execute({
        toolName,
        operation: 'update',
        arguments: { path: `file-${String(index)}.ts` },
      });
      return undefined;
    } catch (error) {
      return error;
    }
  };
  const failures = async (count: number, toolName?: string): Promise<string[]> => {
    const messages: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const error = await failure(index, toolName);
      messages.push(error instanceof Error ? error.message : '');
    }
    return messages;
  };
  return { stuck, guard, toolkit, original, failure, failures };
}

describe('different calls that keep failing for one cause, in the SDK', () => {
  it('passes the first failures through untouched, then puts the advice first', async () => {
    const h = setup('Type error in module graph');
    await h.failures(NO_PROGRESS_NUDGE_AT - 2);
    expect(await h.failure(100)).toBe(h.original);

    const noted = await h.failure(101);

    expect(noted).toBeInstanceOf(Error);
    expect((noted as Error).message).toMatch(
      /^This is failure \d+ with the same cause.*Change strategy.*Type error in module graph$/su,
    );
    expect((noted as Error).cause).toBe(h.original);
  });

  it('ends the run as stuck, once, and describes it as one cause', async () => {
    const h = setup('Type error in module graph');
    await h.failures(NO_PROGRESS_STUCK_AT + 1);

    expect(h.stuck).toHaveLength(1);
    const [info] = h.stuck;
    expect(info).toMatchObject({ tool: 'workspace.file', operation: 'update', sameCause: true });
    expect(h.guard.stuck()).toEqual(info);
    expect(info === undefined ? '' : describeStuck(info)).toMatch(
      /^STUCK: workspace\.file update calls kept failing for the same reason/u,
    );
  });

  it('starts over after a change that worked', async () => {
    const h = setup('Type error in module graph');
    await h.failures(NO_PROGRESS_NUDGE_AT - 1);
    await h.toolkit.execute({
      toolName: 'workspace.file',
      operation: 'update',
      arguments: { ok: true },
    });

    expect(await h.failure(100)).toBe(h.original);
  });

  it('never counts a refusal, so the model is not told to find a way round it', async () => {
    const h = setup('Writing here is not permitted for this run.');
    const messages = await h.failures(NO_PROGRESS_STUCK_AT + 2);

    expect(new Set(messages)).toEqual(new Set([h.original.message]));
    expect(h.stuck).toEqual([]);
  });

  it('advises but never stops a tool whose answer changes over time', async () => {
    const h = setup('Service is starting');
    const messages = await h.failures(NO_PROGRESS_STUCK_AT + 2, 'http.request');

    expect(messages.at(-1)).toContain('STOP retrying this approach');
    expect(h.stuck).toEqual([]);
  });
});
