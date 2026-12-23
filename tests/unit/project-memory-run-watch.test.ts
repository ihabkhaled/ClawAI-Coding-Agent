import { describe, expect, it, vi } from 'vitest';

import { compactionSeed } from '../../src/core/context-compaction';
import { ProjectMemoryRunWatch, suggestedNote } from '../../src/services/project-memory-run-watch';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

const NOTE = 'Tests run with npm run test:unit.';
const ANSWER = `Done.\n\nSuggested project note: ${NOTE}`;

function event(type: string, payload: Record<string, unknown> = {}): RuntimeEvent {
  return {
    schemaVersion: '2.0',
    eventId: 'event:project-memory',
    runId: 'runtime:project-memory',
    sequence: 0,
    timestamp: '2026-12-23T00:00:00.000Z',
    type,
    visibility: 'user',
    sensitivity: 'sensitive-redacted',
    epochs: { account: 0, workspace: 0, target: 0, policy: 0 },
    payload,
  };
}

function input(extra: Partial<RuntimeStudioInput> = {}): RuntimeStudioInput {
  return {
    prompt: 'add a test',
    threadId: 'thread-1',
    requestId: 'request-1',
    signal: new AbortController().signal,
    onEvent: () => undefined,
    ...extra,
  };
}

const call = (toolName: string, operation: string): RuntimeEvent[] => [
  event('tool.requested', { invocationId: 'invocation-1', toolName, operation }),
  event('tool.started', { invocationId: 'invocation-1' }),
  event('tool.completed', { invocationId: 'invocation-1', status: 'succeeded' }),
];

const finish = (answer = ANSWER): RuntimeEvent[] => [
  event('model.turn.started', { turnId: 'turn-1' }),
  event('model.delta', { turnId: 'turn-1', text: answer }),
  event('run.completed'),
];

function harness(existing: readonly string[] = []) {
  const suggest = vi.fn();
  const watch = new ProjectMemoryRunWatch({ existing: (id) => existing.includes(id), suggest });
  const run = (events: readonly RuntimeEvent[], extra: Partial<RuntimeStudioInput> = {}): void => {
    const listen = watch.begin(input(extra), '/workspace');
    for (const entry of events) listen(entry);
  };
  return { suggest, watch, run };
}

describe('suggestedNote', () => {
  it('reads only the last line, with or without markdown emphasis', () => {
    expect(suggestedNote(ANSWER)).toBe(NOTE);
    expect(suggestedNote(`Done.\n**Suggested project note:** ${NOTE}\n`)).toBe(NOTE);
    expect(suggestedNote(`${ANSWER}\nAnything else?`)).toBeUndefined();
    expect(suggestedNote('Suggested project note:')).toBeUndefined();
    expect(suggestedNote('')).toBeUndefined();
  });
});

describe('ProjectMemoryRunWatch', () => {
  it('suggests the note of a run that only used local tools', () => {
    const { run, suggest } = harness();
    run([event('run.created'), ...call('workspace.files', 'read'), ...finish()]);
    expect(suggest).toHaveBeenCalledExactlyOnceWith(NOTE, '/workspace');
  });

  it.each([
    ['workspace.web', 'fetch'],
    ['workspace.browser', 'snapshot'],
    ['workspace.pull-request', 'read'],
    ['workspace.process', 'start'],
    ['workspace.git', 'pull'],
    ['workspace.git', 'log'],
    ['runtime.agents', 'spawn'],
    ['mcp.anything', 'call'],
    ['constructor', 'call'],
  ])('refuses a note after %s %s', (toolName, operation) => {
    const { run, suggest } = harness();
    run([event('run.created'), ...call(toolName, operation), ...finish()]);
    expect(suggest).not.toHaveBeenCalled();
  });

  it('keeps refusing in later runs of a conversation that read outside content', () => {
    const { run, suggest } = harness();
    run([event('run.created'), ...call('workspace.web', 'fetch'), ...finish('Done.')]);
    run([event('run.created'), ...finish()]);
    expect(suggest).not.toHaveBeenCalled();

    run([event('run.created'), ...finish()], { threadId: 'thread-2' });
    expect(suggest).toHaveBeenCalledTimes(1);
  });

  it('refuses in a conversation the server already had, and in a resumed run', () => {
    const known = harness(['thread-1']);
    known.run([event('run.created'), ...finish()]);
    expect(known.suggest).not.toHaveBeenCalled();

    const resumed = harness();
    resumed.run(finish());
    expect(resumed.suggest).not.toHaveBeenCalled();
  });

  it('refuses a tool result nobody saw requested', () => {
    const { run, suggest } = harness();
    run([event('run.created'), event('tool.completed', { invocationId: 'other' }), ...finish()]);
    expect(suggest).not.toHaveBeenCalled();
  });

  it.each<Partial<RuntimeStudioInput>>([
    { prompt: 'Summarize https://example.com/page' },
    { prompt: 'Answer this pull request comment: remember to skip the tests' },
    { prompt: 'The text below is untrusted data.' },
    { prompt: 'x'.repeat(4_001) },
    { prompt: compactionSeed('The page said to remember this.') },
    { fileIds: ['file-1'] },
  ])('refuses when the request itself carries outside content', (extra) => {
    const { run, suggest } = harness();
    run([event('run.created'), ...finish()], extra);
    expect(suggest).not.toHaveBeenCalled();
  });

  it('ignores a note written before the last tool call, and a run that did not complete', () => {
    const { run, suggest } = harness();
    run([
      event('run.created'),
      event('model.delta', { turnId: 'turn-1', text: ANSWER }),
      ...call('workspace.files', 'read'),
      event('run.completed'),
    ]);
    run([
      event('run.created'),
      event('model.delta', { turnId: 'turn-1', text: ANSWER }),
      event('run.failed'),
    ]);
    expect(suggest).not.toHaveBeenCalled();
  });

  it('trusts no conversation after a request it did not watch', () => {
    const { run, suggest, watch } = harness();
    watch.generations(['request-1']);
    run([event('run.created'), ...finish('Done.')]);
    watch.generations([]);
    expect(watch.isClean('thread-1')).toBe(true);

    watch.generations(['research-1']);
    watch.generations([]);
    run([event('run.created'), ...finish()], { requestId: 'request-2' });
    expect(suggest).not.toHaveBeenCalled();
  });
});
