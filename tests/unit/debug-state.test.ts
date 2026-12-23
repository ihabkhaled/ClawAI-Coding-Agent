import { describe, expect, it, vi } from 'vitest';

import { readDebugState } from '../../src/core/debug-state';
import {
  DEBUG_LAZY_VALUE,
  DEBUG_MAX_SIBLINGS,
  DEBUG_MAX_VARIABLES,
  HIDDEN_VALUE,
} from '../../src/core/editor-readers.constants';
import { fakeGenericToken } from '../helpers/fake-secrets';

import type {
  DebugReadRequest,
  DebugSourcePlace,
  PausedDebugTarget,
} from '../../src/core/debug-state.types';

type Reply = () => unknown;

const secret = fakeGenericToken();
const variable = (name: string, value = '1', variablesReference = 0) => ({
  name,
  value,
  variablesReference,
});

function place(source: string | undefined): DebugSourcePlace {
  if (source?.startsWith('/repo/private') === true) return { kind: 'excluded' };
  if (source?.startsWith('/repo/') === true) return { kind: 'workspace', path: source.slice(6) };
  return { kind: 'outside' };
}

function target(
  replies: Partial<Record<DebugReadRequest, Reply>> = {},
  overrides: Partial<PausedDebugTarget> = {},
) {
  const all: Record<DebugReadRequest, Reply> = {
    threads: () => ({
      threads: [
        { id: 1, name: 'main' },
        { id: 2, name: 'worker' },
      ],
    }),
    stackTrace: () => ({
      stackFrames: [{ id: 10, name: 'run', line: 7, source: { path: '/repo/src/a.ts' } }],
    }),
    scopes: () => ({ scopes: [{ name: 'Local', variablesReference: 100, expensive: false }] }),
    variables: () => ({ variables: [variable('count', '3')] }),
    ...replies,
  };
  const request = vi.fn(async (command: DebugReadRequest, _args: object): Promise<unknown> =>
    all[command](),
  );
  const paused: PausedDebugTarget = {
    sessionName: 'Launch',
    sessionType: 'node',
    threadId: 1,
    frameId: 10,
    request,
    place,
    stillPaused: () => true,
    ...overrides,
  };
  return { paused, request };
}

const limits = { depth: 2, timeoutMs: 5_000 };

describe('readDebugState', () => {
  it('returns threads, stack, scopes and variables', async () => {
    const { paused } = target();

    await expect(readDebugState(paused, limits)).resolves.toEqual({
      session: 'Launch',
      type: 'node',
      threads: [
        { name: 'main', selected: true },
        { name: 'worker', selected: false },
      ],
      stack: [{ name: 'run', source: 'src/a.ts', line: 7, inspected: true }],
      scopes: [{ name: 'Local', variables: [{ name: 'count', value: '3' }] }],
      incomplete: false,
    });
  });

  it('sends the four read requests and nothing else', async () => {
    const { paused, request } = target({
      variables: () => ({ variables: [variable('loop', '{…}', 100)] }),
    });
    await readDebugState(paused, { ...limits, depth: 3 });

    expect(new Set(request.mock.calls.map(([command]) => command))).toEqual(
      new Set(['threads', 'stackTrace', 'scopes', 'variables']),
    );
    // One request per level: a value that contains itself ends at the depth.
    expect(request.mock.calls.filter(([command]) => command === 'variables')).toHaveLength(3);
  });

  it('hides values whose names are secret and never opens them', async () => {
    const { paused, request } = target({
      variables: () => ({
        variables: [
          variable('password', secret, 7),
          variable('pwd', secret),
          variable('options', `{ apiKey: '${secret}' }`),
        ],
      }),
    });

    const state = await readDebugState(paused, limits);

    expect(JSON.stringify(state)).not.toContain(secret);
    expect(state.scopes[0]?.variables[0]).toEqual({ name: 'password', value: HIDDEN_VALUE });
    expect(request).not.toHaveBeenCalledWith('variables', { variablesReference: 7 });
  });

  it('never opens a getter, because that runs code in the program', async () => {
    const { paused, request } = target({
      variables: () => ({
        variables: [{ ...variable('total', '(...)', 9), presentationHint: { lazy: true } }],
      }),
    });

    const state = await readDebugState(paused, limits);

    expect(state.scopes[0]?.variables).toEqual([{ name: 'total', value: DEBUG_LAZY_VALUE }]);
    expect(request).not.toHaveBeenCalledWith('variables', { variablesReference: 9 });
  });

  it('leaves expensive scopes and engine internals closed', async () => {
    const { paused } = target({
      scopes: () => ({
        scopes: [
          { name: 'Global', variablesReference: 1, expensive: true },
          { name: 'Local', variablesReference: 2, expensive: false },
        ],
      }),
      variables: () => ({ variables: [variable('[[Prototype]]', 'Object', 3), variable('a')] }),
    });

    const state = await readDebugState(paused, limits);

    expect(state.scopes).toEqual([{ name: 'Local', variables: [{ name: 'a', value: '1' }] }]);
  });

  it('names no function, line or variable of an excluded file', async () => {
    const { paused, request } = target({
      stackTrace: () => ({
        stackFrames: [
          { id: 10, name: 'decryptAll', line: 3, source: { path: '/repo/private/k.ts' } },
          { id: 11, name: 'main', line: 9, source: { path: '/repo/src/main.ts' } },
        ],
      }),
    });

    const state = await readDebugState(paused, limits);

    expect(JSON.stringify(state)).not.toContain('decryptAll');
    expect(state.stack[0]).toEqual({
      name: '[hidden]',
      source: '[excluded file]',
      inspected: false,
    });
    expect(state.stack[1]?.inspected).toBe(true);
    expect(request).toHaveBeenCalledWith('scopes', { frameId: 11 });
  });

  it('reads no variables when no frame is in the workspace', async () => {
    const { paused, request } = target({
      stackTrace: () => ({ stackFrames: [{ id: 10, name: 'lib', source: { path: '/usr/l.js' } }] }),
    });

    const state = await readDebugState(paused, limits);

    expect(state.scopes).toEqual([]);
    expect(JSON.stringify(state)).not.toContain('/usr');
    expect(request.mock.calls.some(([command]) => command === 'scopes')).toBe(false);
  });

  it('bounds siblings and the total, and says so', async () => {
    const many = Array.from({ length: 500 }, (_, index) =>
      variable(`v${String(index)}`, '{…}', 100),
    );
    const { paused } = target({ variables: () => ({ variables: many }) });

    const state = await readDebugState(paused, { ...limits, depth: 3 });

    expect(state.incomplete).toBe(true);
    expect(state.scopes[0]?.variables.length).toBeLessThanOrEqual(DEBUG_MAX_SIBLINGS);
    expect(JSON.stringify(state).match(/"value"/gu)?.length).toBeLessThanOrEqual(
      DEBUG_MAX_VARIABLES,
    );
  });

  it('keeps the rest when the debugger refuses a part', async () => {
    const { paused } = target({
      variables: () => {
        throw new Error('no');
      },
    });

    const state = await readDebugState(paused, limits);

    expect(state.incomplete).toBe(true);
    expect(state.stack).toHaveLength(1);
  });

  it('gives up on a debugger that never answers', async () => {
    const { paused } = target({ stackTrace: () => new Promise(() => undefined) });

    await expect(readDebugState(paused, { ...limits, timeoutMs: 20 })).rejects.toThrow(
      'did not answer',
    );
  });

  it('stops when the run is stopped', async () => {
    const { paused } = target({ variables: () => new Promise(() => undefined) });
    const stop = new AbortController();
    const reading = readDebugState(paused, limits, stop.signal);
    stop.abort();

    await expect(reading).rejects.toThrow();
  });

  it('refuses a reading the program moved on from', async () => {
    const { paused } = target({}, { stillPaused: () => false });

    await expect(readDebugState(paused, limits)).rejects.toThrow('moved on');
  });

  it('refuses a malformed stack', async () => {
    const { paused } = target({ stackTrace: () => ({ stackFrames: 'none' }) });

    await expect(readDebugState(paused, limits)).rejects.toThrow();
  });
});
