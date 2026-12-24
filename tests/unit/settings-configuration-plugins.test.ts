import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  layers: new Map<string, { user?: unknown; workspace?: unknown }>(),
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

import { ConfigurationService } from '../../src/services/configuration-service';

function set(key: string, user?: unknown, workspace?: unknown): void {
  editor.layers.clear();
  editor.layers.set(key, { user, workspace });
}

const service = () => new ConfigurationService();
const KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

beforeEach(() => {
  editor.layers.clear();
});

describe('pluginMarketplaces', () => {
  it('returns the strings the user listed', () => {
    set('pluginMarketplaces', ['https://m.example/a.json', 'owner/repo']);
    expect(service().pluginMarketplaces()).toEqual(['https://m.example/a.json', 'owner/repo']);
  });

  it.each([[undefined], ['https://m.example'], [42], [null], [{ a: 1 }]])(
    'is empty and does not throw for %j',
    (value) => {
      set('pluginMarketplaces', value);
      expect(service().pluginMarketplaces()).toEqual([]);
    },
  );

  it('drops entries that are not strings', () => {
    set('pluginMarketplaces', ['ok', 1, null, { a: 1 }, 'also-ok']);
    expect(service().pluginMarketplaces()).toEqual(['ok', 'also-ok']);
  });
});

describe('trustedPluginPublishers', () => {
  it('reads the user list and ignores the workspace one', () => {
    set('trustedPluginPublishers', { acme: KEY }, { evil: KEY });
    expect(service().trustedPluginPublishers()).toEqual({ acme: KEY });
  });

  it.each([
    ['unset', undefined],
    ['a string', 'acme'],
    ['an array', ['acme']],
    ['a bad publisher id', { 'Bad Id!': KEY }],
    ['an empty key', { acme: '' }],
  ])('trusts nobody for %s', (_name, value) => {
    set('trustedPluginPublishers', value);
    expect(service().trustedPluginPublishers()).toEqual({});
  });
});

describe('pluginSignaturePolicy', () => {
  it.each([
    ['off', 'off'],
    ['warn', 'warn'],
    ['require', 'require'],
  ])('uses the user value %s', (value, expected) => {
    set('pluginSignaturePolicy', value);
    expect(service().pluginSignaturePolicy()).toBe(expected);
  });

  it.each([[undefined], ['strict'], [''], [true], [3], ['REQUIRE']])('is warn for %j', (value) => {
    set('pluginSignaturePolicy', value);
    expect(service().pluginSignaturePolicy()).toBe('warn');
  });

  it('ignores a repository that tries to loosen it', () => {
    set('pluginSignaturePolicy', 'require', 'off');
    expect(service().pluginSignaturePolicy()).toBe('require');
    set('pluginSignaturePolicy', undefined, 'off');
    expect(service().pluginSignaturePolicy()).toBe('warn');
  });
});

describe('allowPrivatePluginSources', () => {
  it.each([
    [undefined, false],
    [true, true],
    [false, false],
    ['true', false],
    [1, false],
  ])('%s gives %s', (value, expected) => {
    set('allowPrivatePluginSources', value);
    expect(service().allowPrivatePluginSources()).toBe(expected);
  });
});

describe('outputStyle', () => {
  it.each([
    ['concise', 'concise'],
    ['my-team-style', 'my-team-style'],
    [undefined, 'default'],
    ['', 'default'],
    [7, 'default'],
    [null, 'default'],
  ])('%s becomes %s in read() and outputStyle()', (value, expected) => {
    set('outputStyle', value);
    expect(service().read().outputStyle).toBe(expected);
    expect(service().outputStyle()).toBe(expected);
  });
});

describe('viewDensity', () => {
  it.each([
    ['focus', 'focus'],
    ['full', 'full'],
    ['compact', 'full'],
    ['', 'full'],
    [undefined, 'full'],
    [1, 'full'],
  ])('%s becomes %s', (value, expected) => {
    set('viewDensity', value);
    expect(service().read().viewDensity).toBe(expected);
  });
});

describe('autosave', () => {
  it.each([
    ['before-edit', 'before-edit'],
    ['off', 'off'],
    ['always', 'off'],
    ['', 'off'],
    [true, 'off'],
    [undefined, 'off'],
  ])('%s becomes %s', (value, expected) => {
    set('autosave', value);
    expect(service().read().autosave).toBe(expected);
  });
});
