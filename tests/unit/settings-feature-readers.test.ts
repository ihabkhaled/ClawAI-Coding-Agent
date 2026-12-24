import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  layers: new Map<string, { user?: unknown; workspace?: unknown }>(),
  trusted: true,
  store: [] as { retentionMs: () => number }[],
}));
const runCommandSpec = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => {
  const configuration = {
    get: (key: string): unknown => {
      const layer = editor.layers.get(key);
      return layer?.workspace ?? layer?.user;
    },
    inspect: (key: string) => {
      const layer = editor.layers.get(key);
      return { key, globalValue: layer?.user, workspaceValue: layer?.workspace };
    },
  };
  return {
    l10n: { t: (message: string) => message },
    env: { language: 'en' },
    commands: { registerCommand: () => ({ dispose: () => undefined }) },
    window: {},
    workspace: {
      get isTrusted() {
        return editor.trusted;
      },
      getConfiguration: () => configuration,
      onDidChangeConfiguration: () => ({ dispose: () => undefined }),
    },
  };
});
vi.mock('../../src/infrastructure/bounded-command-runner', () => ({ runCommandSpec }));
vi.mock('../../src/services/browser-evidence-store', () => ({
  BrowserEvidenceStore: class {
    constructor(options: { retentionMs: () => number }) {
      editor.store.push(options);
    }
    cleanupExpired = async () => [];
  },
}));

import { planFileCreation } from '../../src/core/file-creation';
import { readOptInToolValues } from '../../src/core/opt-in-tool-settings';
import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { ConfigurationService } from '../../src/services/configuration-service';
import { userProtectedPaths, userRunsRepositoryHooks } from '../../src/services/feature-settings';
import { registerBrowserEvidence } from '../../src/services/features/browser-evidence-feature';
import { registerProjectMemory } from '../../src/services/features/project-memory-feature';
import { GitAgentService } from '../../src/services/git-agent-service';
import { projectMemoryRun } from '../../src/services/project-memory-context';
import { SUGGESTED_NOTE_REQUEST } from '../../src/services/project-memory-context.constants';
import { ZeroRetentionController } from '../../src/services/zero-retention-controller';

import type { FeatureHost } from '../../src/services/feature-host.types';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

const DAY = 24 * 60 * 60 * 1000;

function set(key: string, user?: unknown, workspace?: unknown): void {
  editor.layers.clear();
  editor.layers.set(key, { user, workspace });
}

beforeEach(() => {
  editor.layers.clear();
  editor.trusted = true;
  editor.store.length = 0;
  runCommandSpec.mockReset();
});

afterEach(() => {
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

describe('tools.contractChecksEnabled', () => {
  const values = (value: unknown) =>
    readOptInToolValues((key) => (key === 'tools.contractChecksEnabled' ? value : undefined));

  it.each([
    [true, true],
    [false, false],
    [undefined, false],
    ['true', false],
    [1, false],
    [{}, false],
  ])('%j gives %s', (value, expected) => {
    expect(values(value).contractChecksEnabled).toBe(expected);
  });
});

describe('zeroDataRetention', () => {
  const state = { snapshot: {}, subscribe: () => () => undefined };
  const apply = () => {
    const controller = new ZeroRetentionController(state as never, zeroRetentionPosture);
    controller.dispose();
  };

  it('turns the process-wide posture on and off', () => {
    set('zeroDataRetention', true);
    apply();
    expect(zeroRetentionPosture.current()).toEqual({ active: true, source: 'setting' });
    set('zeroDataRetention', false);
    apply();
    expect(zeroRetentionPosture.active()).toBe(false);
  });

  it.each([[undefined], ['true'], [1], [null], ['']])('stays off for %j', (value) => {
    set('zeroDataRetention', value);
    expect(new ConfigurationService().zeroDataRetention()).toBe(false);
    apply();
    expect(zeroRetentionPosture.active()).toBe(false);
  });

  it('is read as a boolean only', () => {
    set('zeroDataRetention', true);
    expect(new ConfigurationService().zeroDataRetention()).toBe(true);
  });
});

describe('projectMemorySuggestions', () => {
  const ask = (): string => {
    const host = {
      context: { globalStorageUri: { fsPath: path.resolve('/nowhere/state') } },
      logger: { info: vi.fn(), error: vi.fn() },
      state: {
        snapshot: { history: [] },
        subscribe: (listener: (snapshot: unknown) => void) => {
          listener({ generationQueue: { active: [] } });
          return () => undefined;
        },
      },
      workspaceScope: { selectedFolderPath: () => path.resolve('/nowhere/work') },
    };
    const disposables = registerProjectMemory(host as unknown as FeatureHost);
    const input: RuntimeStudioInput = {
      prompt: 'p',
      threadId: `thread-${String(Math.random())}`,
      requestId: 'r',
      signal: new AbortController().signal,
      onEvent: () => undefined,
    };
    const preamble = projectMemoryRun(input, () => path.resolve('/nowhere/work')).preamble();
    for (const entry of disposables) entry.dispose();
    return preamble;
  };

  it('asks for a suggestion by default and when true', () => {
    expect(ask()).toBe(SUGGESTED_NOTE_REQUEST);
    set('projectMemorySuggestions', true);
    expect(ask()).toBe(SUGGESTED_NOTE_REQUEST);
  });

  it('stops asking when the user turns it off', () => {
    set('projectMemorySuggestions', false);
    expect(ask()).toBe('');
  });

  it('ignores a repository that turns it off, and bad values', () => {
    set('projectMemorySuggestions', undefined, false);
    expect(ask()).toBe(SUGGESTED_NOTE_REQUEST);
    for (const bad of ['false', 0, null, 'off']) {
      set('projectMemorySuggestions', bad);
      expect(ask()).toBe(SUGGESTED_NOTE_REQUEST);
    }
  });
});

describe('browserEvidence.retentionDays', () => {
  const retention = (): number => {
    const host = {
      studio: { browserArtifactRoot: path.resolve('/nowhere/evidence') },
      context: { workspaceState: { get: () => undefined, update: async () => undefined } },
      chatView: { extras: { on: () => ({ dispose: () => undefined }) }, postExtra: vi.fn() },
      coordinator: {},
      logger: { warn: vi.fn() },
      state: { snapshot: { runtime: { runs: {} } }, subscribe: () => () => undefined },
    };
    const disposables = registerBrowserEvidence(host as unknown as FeatureHost);
    const found = editor.store.at(-1)?.retentionMs();
    for (const entry of disposables) entry.dispose();
    return found ?? Number.NaN;
  };

  it.each([
    [undefined, 7],
    [1, 1],
    [14, 14],
    [30, 30],
  ])('%s days is a cutoff of %s days', (value, days) => {
    set('browserEvidence.retentionDays', value);
    expect(retention()).toBe(days * DAY);
  });

  it.each([[0], [-2], [31], [2.5], ['7'], [Number.NaN], [null], ['']])(
    'falls back to 7 days for %j',
    (value) => {
      set('browserEvidence.retentionDays', value);
      expect(retention()).toBe(7 * DAY);
    },
  );

  it('ignores the repository value', () => {
    set('browserEvidence.retentionDays', undefined, 30);
    expect(retention()).toBe(7 * DAY);
  });
});

describe('protectedPaths', () => {
  const create = (target: string): boolean => {
    try {
      planFileCreation({ path: target, protectedPaths: userProtectedPaths() });
      return true;
    } catch {
      return false;
    }
  };

  it('adds the user patterns to what the agent may not create', () => {
    expect(create('docs/roadmap.pdf')).toBe(true);
    set('protectedPaths', ['docs/roadmap.*']);
    expect(create('docs/roadmap.pdf')).toBe(false);
    expect(create('docs/other.pdf')).toBe(true);
  });

  it('ignores the repository list', () => {
    set('protectedPaths', undefined, ['docs/**']);
    expect(userProtectedPaths()).toEqual([]);
    expect(create('docs/a.pdf')).toBe(true);
  });

  it('drops bad entries one by one and a bad shape as a whole', () => {
    set('protectedPaths', ['keep/**', 5, null, '', '   ', 'x'.repeat(501)]);
    expect(userProtectedPaths()).toEqual(['keep/**']);
    for (const bad of ['keep/**', 42, { a: 1 }, true]) {
      set('protectedPaths', bad);
      expect(userProtectedPaths()).toEqual([]);
    }
  });

  it('keeps at most 200 entries', () => {
    set(
      'protectedPaths',
      Array.from({ length: 300 }, (_unused, index) => `p${String(index)}/**`),
    );
    expect(userProtectedPaths()).toHaveLength(200);
  });
});

describe('git.runRepositoryHooks', () => {
  const ok = { stdout: '+a\n', stderr: '', exitCode: 0, cancelled: false, timedOut: false };
  const push = async (): Promise<{ hooksEnabled?: boolean; ranWithHooks: boolean }> => {
    runCommandSpec.mockResolvedValue(ok);
    const files = { workspaceRootUri: () => ({ fsPath: path.resolve('/repo') }) };
    const service = new GitAgentService(files as never, async () => true, userRunsRepositoryHooks);
    const receipt = await service.execute({
      rootKey: 'source',
      operation: 'push',
      refspec: 'main',
    });
    const calls = runCommandSpec.mock.calls as unknown[][];
    const pushCall = calls.find(
      (call) => (call[0] as { arguments: string[] }).arguments[0] === 'push',
    );
    return { ...receipt, ranWithHooks: pushCall?.[5] === true };
  };

  it('is off by default and runs git without the repository hooks', async () => {
    expect(userRunsRepositoryHooks()).toBe(false);
    await expect(push()).resolves.toMatchObject({ hooksEnabled: false, ranWithHooks: false });
  });

  it('lets git run the hooks once the user turns it on', async () => {
    set('git.runRepositoryHooks', true);
    await expect(push()).resolves.toMatchObject({ hooksEnabled: true, ranWithHooks: true });
  });

  it.each([['true'], [1], [null], ['yes']])('stays off for %j', (value) => {
    set('git.runRepositoryHooks', value);
    expect(userRunsRepositoryHooks()).toBe(false);
  });

  it('ignores a repository that asks for the hooks', () => {
    set('git.runRepositoryHooks', undefined, true);
    expect(userRunsRepositoryHooks()).toBe(false);
  });
});
