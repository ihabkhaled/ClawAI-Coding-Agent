import { describe, expect, it, vi } from 'vitest';

import { buildModelTeamBrief } from '../../src/core/model-team-brief';
import { changeIdentity, readModelTeamChange } from '../../src/services/model-team-change';
import { watchAgentRuns } from '../../src/services/model-team-run-watcher';

import type { StateListener } from '../../src/core/extension-state';
import type { ModelTeamChangePorts } from '../../src/services/model-team-change.types';

const diff = 'diff --git a/src/a.ts b/src/a.ts\n+new\n';

function ports(overrides: Partial<ModelTeamChangePorts> = {}): ModelTeamChangePorts {
  return {
    git: (operation) => Promise.resolve(operation === 'diff' ? diff : ''),
    isRepositoryTop: () => Promise.resolve(true),
    readText: () => Promise.resolve('line one\nline two'),
    isExcluded: () => false,
    ...overrides,
  };
}

function withStatus(status: string): Partial<ModelTeamChangePorts> {
  return { git: (operation) => Promise.resolve(operation === 'diff' ? diff : status) };
}

describe('readModelTeamChange', () => {
  it('adds new files to the diff', async () => {
    const change = await readModelTeamChange(ports(withStatus('# branch.head main\n? src/b.ts\n')));
    expect(change).toContain('+new');
    expect(change).toContain('diff --git a/src/b.ts b/src/b.ts\nnew file\n+line one\n+line two');
  });

  it('does not read git at all from a subfolder of a repository', async () => {
    const git = vi.fn(() => Promise.resolve(diff));
    const change = await readModelTeamChange(
      ports({ git, isRepositoryTop: () => Promise.resolve(false) }),
    );
    expect(change).toBeUndefined();
    expect(git).not.toHaveBeenCalled();
  });

  it('never opens a new secret or excluded file, and the brief counts it as withheld', async () => {
    const readText = vi.fn(() => Promise.resolve('HIDDEN'));
    const change = await readModelTeamChange(
      ports({
        ...withStatus('? .env\n? private/x.md\n'),
        readText,
        isExcluded: (path) => path.startsWith('private/'),
      }),
    );
    expect(readText).not.toHaveBeenCalled();
    const brief = buildModelTeamBrief({
      task: '',
      diff: change ?? '',
      isExcluded: (path) => path.startsWith('private/'),
    });
    expect(brief.omittedFiles).toBe(2);
    expect(brief.changedPaths).toEqual(['src/a.ts']);
  });

  it('names a link, a large file and a binary file without their content', async () => {
    const change = await readModelTeamChange(
      ports({
        ...withStatus('? link\n? image.bin\n'),
        readText: (path) => Promise.resolve(path === 'link' ? undefined : 'a\0b'),
      }),
    );
    expect(change?.match(/content not shown/gu)).toHaveLength(2);
    expect(change).not.toContain('\0');
  });

  it('cannot be given a fake file header by the content of a new file', async () => {
    const change = await readModelTeamChange(
      ports({
        ...withStatus('? notes.txt\n'),
        readText: () => Promise.resolve('diff --git a/x b/x\nhello'),
      }),
    );
    const brief = buildModelTeamBrief({ task: '', diff: change ?? '', isExcluded: () => false });
    expect(brief.changedPaths).toEqual(['notes.txt', 'src/a.ts']);
  });

  it('identifies the same change by the same value', () => {
    expect(changeIdentity(diff)).toBe(changeIdentity(diff));
    expect(changeIdentity(diff)).not.toBe(changeIdentity(`${diff}+more\n`));
  });
});

describe('watchAgentRuns', () => {
  function harness() {
    let publish: StateListener = () => undefined;
    const started = vi.fn();
    const finished = vi.fn();
    const push = (runs: Record<string, string>, prompts: readonly string[]): void => {
      publish({
        generationQueue: {
          active: prompts.map((prompt) => ({ kind: 'agent', prompt })),
          pending: [],
          capacity: 2,
        },
        runtime: {
          runs: Object.fromEntries(
            Object.entries(runs).map(([runId, status]) => [runId, { runId, status }]),
          ),
        },
      } as never);
    };
    const stop = vi.fn();
    const watcher = watchAgentRuns(
      {
        subscribe: (listener) => {
          publish = listener;
          push({}, []);
          return stop;
        },
      },
      { started, finished },
    );
    return { push, started, finished, stop, watcher };
  }

  it('reports a finished run once, after its request has settled', () => {
    const { push, started, finished } = harness();
    push({ r1: 'running' }, ['Fix it']);
    push({ r1: 'completed' }, ['Fix it']);
    expect(started).toHaveBeenCalledOnce();
    expect(finished).not.toHaveBeenCalled();
    push({ r1: 'completed' }, []);
    push({ r1: 'completed' }, []);
    expect(finished.mock.calls).toEqual([['Fix it']]);
  });

  it.each(['failed', 'cancelled', 'blocked'])('does not report a %s run', (status) => {
    const { push, finished } = harness();
    push({ r1: 'running' }, ['Fix it']);
    push({ r1: status }, []);
    expect(finished).not.toHaveBeenCalled();
  });

  it('does not report a run it never saw running, and does not guess between two requests', () => {
    const { push, finished } = harness();
    push({ old: 'completed' }, []);
    expect(finished).not.toHaveBeenCalled();
    push({ r1: 'running' }, ['One', 'Two']);
    push({ r1: 'completed' }, ['One', 'Two']);
    push({ r1: 'completed' }, []);
    expect(finished.mock.calls).toEqual([['']]);
  });

  it('stops watching when disposed', () => {
    const { watcher, stop } = harness();
    watcher.dispose();
    expect(stop).toHaveBeenCalledOnce();
  });
});
