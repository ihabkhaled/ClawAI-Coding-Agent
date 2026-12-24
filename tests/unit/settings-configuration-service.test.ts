import { beforeEach, describe, expect, it, vi } from 'vitest';

/** One setting as the editor reports it: the user's value, the workspace's value, nothing else. */
interface Layers {
  readonly user?: unknown;
  readonly workspace?: unknown;
}

const editor = vi.hoisted(() => ({
  layers: new Map<string, { user?: unknown; workspace?: unknown }>(),
  clientOptions: [] as { timeoutMs: number }[],
}));

vi.mock('vscode', () => {
  const configuration = {
    get: (key: string, fallback?: unknown): unknown => {
      const layer = editor.layers.get(key);
      return layer?.workspace ?? layer?.user ?? fallback;
    },
    inspect: (key: string) => {
      const layer = editor.layers.get(key);
      return { key, globalValue: layer?.user, workspaceValue: layer?.workspace };
    },
    update: vi.fn(),
  };
  return {
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    l10n: { t: (message: string) => message },
    workspace: { getConfiguration: () => configuration, workspaceFolders: undefined },
  };
});

vi.mock('../../src/backend/backend-client', () => ({
  BackendClient: class {
    readonly timeoutMs: number;
    constructor(options: { timeoutMs: number }) {
      this.timeoutMs = options.timeoutMs;
      editor.clientOptions.push(options);
    }
  },
}));

import { collectContext } from '../../src/core/context-collector';
import { createBackendClient } from '../../src/services/agent-coordinator-runtime';
import { ConfigurationService } from '../../src/services/configuration-service';
import { runtimeBrowserScope } from '../../src/services/runtime-studio-helpers';

function set(values: Readonly<Record<string, Layers>>): void {
  editor.layers.clear();
  for (const [key, layer] of Object.entries(values)) editor.layers.set(key, { ...layer });
}

const read = () => new ConfigurationService().read();

beforeEach(() => {
  editor.layers.clear();
  editor.clientOptions.length = 0;
});

describe('requestTimeoutMs', () => {
  it('reaches the backend client', () => {
    set({ requestTimeoutMs: { user: 12_000 } });
    createBackendClient(read(), {} as never);
    expect(editor.clientOptions.at(-1)?.timeoutMs).toBe(12_000);
  });

  it.each([
    ['unset', undefined, 60_000],
    ['a string', '5000', 60_000],
    ['NaN', Number.NaN, 60_000],
    ['Infinity', Number.POSITIVE_INFINITY, 60_000],
    ['an empty string', '', 60_000],
    ['zero', 0, 1_000],
    ['negative', -5, 1_000],
    ['too large', 99_999_999, 300_000],
    ['a fraction', 2_500.6, 2_501],
  ])('is safe when %s', (_name, value, expected) => {
    set({ requestTimeoutMs: { user: value } });
    expect(read().requestTimeoutMs).toBe(expected);
  });
});

describe('maxContextBytes and maxContextFiles', () => {
  const files = ['a', 'b', 'c', 'd'].map((name) => ({
    path: `${name}.ts`,
    content: 'x'.repeat(2_000),
  }));
  const collect = () => {
    const { maxContextBytes, maxContextFiles } = read();
    return collectContext(files, {
      exclude: [],
      maxBytes: maxContextBytes,
      maxFiles: maxContextFiles,
    });
  };

  it('change how many files and bytes the collector keeps', () => {
    set({ maxContextFiles: { user: 2 }, maxContextBytes: { user: 1_000_000 } });
    expect(collect().files).toHaveLength(2);
    set({ maxContextFiles: { user: 4 }, maxContextBytes: { user: 4_500 } });
    expect(collect().files.length).toBeLessThan(4);
    expect(collect().receipt.truncated).toBe(true);
  });

  it.each([
    ['a string', 'many', 40, 200_000],
    ['NaN', Number.NaN, 40, 200_000],
    ['zero', 0, 1, 1_000],
    ['negative', -3, 1, 1_000],
    ['too large', 5_000_000, 200, 2_000_000],
  ])('are safe when %s', (_name, value, files, bytes) => {
    set({ maxContextFiles: { user: value }, maxContextBytes: { user: value } });
    expect(read()).toMatchObject({ maxContextFiles: files, maxContextBytes: bytes });
  });
});

describe('historyLimit', () => {
  it.each([
    [undefined, 50],
    [20, 20],
    ['20', 50],
    [Number.NaN, 50],
    [0, 5],
    [-1, 5],
    [100_000, 500],
  ])('%s becomes %s', (value, expected) => {
    set({ historyLimit: { user: value } });
    expect(read().historyLimit).toBe(expected);
  });
});

describe('telemetryEndpoint', () => {
  it.each([
    ['https://otel.example/v1', 'https://otel.example/v1'],
    [undefined, ''],
    [42, ''],
    [null, ''],
    [['x'], ''],
  ])('%s is read as %s', (value, expected) => {
    set({ telemetryEndpoint: { user: value } });
    expect(read().telemetryEndpoint).toBe(expected);
  });
});

describe('codeLensEnabled', () => {
  it.each([
    [undefined, false],
    [true, true],
    [false, false],
    ['true', false],
    [1, false],
    ['', false],
  ])('%s gives %s', (value, expected) => {
    set({ codeLensEnabled: { user: value } });
    expect(read().codeLensEnabled).toBe(expected);
  });
});

describe('browserOrigins', () => {
  it('lets only the user level open private addresses', () => {
    set({
      browserOrigins: {
        user: ['http://10.0.0.5:3000'],
        workspace: ['http://192.168.1.9:80', 'https://docs.example.com'],
      },
    });
    const configuration = read();
    expect(configuration.userBrowserOrigins).toEqual(['http://10.0.0.5:3000']);
    const scope = runtimeBrowserScope(configuration);
    expect(scope.privateOrigins).toContain('http://10.0.0.5:3000');
    expect(scope.privateOrigins).not.toContain('http://192.168.1.9:80');
    expect(scope.allowedOrigins).toContain('https://docs.example.com');
  });

  it.each([['not a list'], [42], [{ a: 1 }], [['ok', 7, null]]])('drops bad shape %j', (value) => {
    set({ browserOrigins: { user: value } });
    const configuration = read();
    expect(configuration.browserOrigins.every((entry) => typeof entry === 'string')).toBe(true);
    expect(configuration.userBrowserOrigins.every((entry) => typeof entry === 'string')).toBe(true);
  });
});
