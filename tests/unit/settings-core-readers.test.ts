import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(
  (): { user: Record<string, unknown>; repository: Record<string, unknown> } => ({
    user: {},
    repository: {},
  }),
);

vi.mock('vscode', () => ({
  workspace: {
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: settings.user[key],
        workspaceValue: settings.repository[key],
        workspaceFolderValue: settings.repository[key],
      }),
      get: (key: string) => settings.repository[key] ?? settings.user[key],
    }),
  },
  ConfigurationTarget: { Global: 1 },
}));

import manifest from '../../package.json';
import { MODEL_TEAM_DEFAULT_LIMITS } from '../../src/core/model-team.constants';
import { readOptInToolValues } from '../../src/core/opt-in-tool-settings';
import { RUNTIME_ENGINE_ON_BY_DEFAULT } from '../../src/core/runtime/runtime-chat-route.constants';
import { userBrowserEngine } from '../../src/infrastructure/browser-engine-setting';
import { editorToolSwitchedOn } from '../../src/infrastructure/vscode-editor-tool-setting';
import { fileCreationSwitchedOn } from '../../src/infrastructure/vscode-file-creation-workspace';
import { readModelTeamSettings } from '../../src/services/model-team-settings';
import { runtimeChatEnabled } from '../../src/services/runtime-chat';

beforeEach(() => {
  settings.user = {};
  settings.repository = {};
});

describe('clawAI.browser.engine', () => {
  it('is chromium by default and takes a guarded engine from the user', () => {
    expect(userBrowserEngine()).toBe('chromium');
    for (const engine of ['chrome', 'msedge', 'firefox']) {
      settings.user['browser.engine'] = engine;
      expect(userBrowserEngine()).toBe(engine);
    }
  });

  it('falls back for webkit, unknown and non-string values', () => {
    for (const value of ['webkit', 'netscape', 7, null, {}]) {
      settings.user['browser.engine'] = value;
      expect(userBrowserEngine()).toBe('chromium');
    }
  });

  it('ignores a repository value', () => {
    settings.repository['browser.engine'] = 'firefox';
    expect(userBrowserEngine()).toBe('chromium');
  });
});

describe('clawAI.modelTeam limits', () => {
  it('uses the defaults when nothing is set', () => {
    expect(readModelTeamSettings().limits).toEqual(MODEL_TEAM_DEFAULT_LIMITS);
  });

  it('uses every in-range user value, one by one', () => {
    settings.user['modelTeam.maxCalls'] = 5;
    settings.user['modelTeam.maxTokens'] = 500_000;
    settings.user['modelTeam.maxRounds'] = 2;
    settings.user['modelTeam.maxSeconds'] = 600;
    expect(readModelTeamSettings().limits).toEqual({
      calls: 5,
      tokens: 500_000,
      rounds: 2,
      seconds: 600,
    });
  });

  it('accepts the edges of each range and refuses one step outside', () => {
    const edges: [string, keyof typeof MODEL_TEAM_DEFAULT_LIMITS, number, number, number][] = [
      ['modelTeam.maxCalls', 'calls', 1, 8, 9],
      ['modelTeam.maxTokens', 'tokens', 20_000, 1_000_000, 1_000_001],
      ['modelTeam.maxRounds', 'rounds', 1, 2, 3],
      ['modelTeam.maxSeconds', 'seconds', 30, 900, 901],
    ];
    for (const [key, name, low, high, over] of edges) {
      settings.user = { [key]: low };
      expect(readModelTeamSettings().limits[name]).toBe(low);
      settings.user = { [key]: high };
      expect(readModelTeamSettings().limits[name]).toBe(high);
      settings.user = { [key]: over };
      expect(readModelTeamSettings().limits[name]).toBe(MODEL_TEAM_DEFAULT_LIMITS[name]);
      settings.user = { [key]: low - 1 };
      expect(readModelTeamSettings().limits[name]).toBe(MODEL_TEAM_DEFAULT_LIMITS[name]);
    }
  });

  it('refuses non-integers and non-numbers', () => {
    for (const value of [2.5, '3', null, Number.NaN]) {
      settings.user['modelTeam.maxCalls'] = value;
      expect(readModelTeamSettings().limits.calls).toBe(MODEL_TEAM_DEFAULT_LIMITS.calls);
    }
  });

  it('never lets a repository raise a limit', () => {
    settings.repository['modelTeam.maxCalls'] = 8;
    settings.repository['modelTeam.maxTokens'] = 1_000_000;
    settings.repository['modelTeam.maxRounds'] = 2;
    settings.repository['modelTeam.maxSeconds'] = 900;
    expect(readModelTeamSettings().limits).toEqual(MODEL_TEAM_DEFAULT_LIMITS);
  });
});

describe('clawAI.tools.mediaCreationEnabled', () => {
  const read = (values: Record<string, unknown>) => readOptInToolValues((key) => values[key]);

  it('is absent by default and only a boolean true turns it on', () => {
    expect(read({})).not.toHaveProperty('mediaCreationEnabled');
    for (const value of ['true', 1, false, null]) {
      expect(read({ 'tools.mediaCreationEnabled': value })).not.toHaveProperty(
        'mediaCreationEnabled',
      );
    }
    expect(read({ 'tools.mediaCreationEnabled': true }).mediaCreationEnabled).toBe(true);
  });

  it('is read from the user-scope accessor it is given, not a repository one', () => {
    const userOnly = (key: string): unknown => settings.user[key];
    settings.repository['tools.mediaCreationEnabled'] = true;
    expect(readOptInToolValues(userOnly)).not.toHaveProperty('mediaCreationEnabled');
    settings.user['tools.mediaCreationEnabled'] = true;
    expect(readOptInToolValues(userOnly).mediaCreationEnabled).toBe(true);
  });
});

describe('the creation tools', () => {
  it.each(['createFilesEnabled', 'mediaCreationEnabled'])('%s ships on', (key) => {
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
      contributes: { configuration: unknown };
    };

    expect(JSON.stringify(manifest.contributes.configuration)).toContain(
      `"clawAI.tools.${key}":{"type":"boolean","default":true`,
    );
  });
});

describe('clawAI.tools.editorEnabled', () => {
  it('is off by default and on only for a user true', () => {
    expect(editorToolSwitchedOn()).toBe(false);
    settings.user['tools.editorEnabled'] = 'yes';
    expect(editorToolSwitchedOn()).toBe(false);
    settings.user['tools.editorEnabled'] = true;
    expect(editorToolSwitchedOn()).toBe(true);
  });

  it('is not enabled by a workspace value', () => {
    settings.repository['tools.editorEnabled'] = true;
    expect(editorToolSwitchedOn()).toBe(false);
  });
});

describe('clawAI.tools.createFilesEnabled', () => {
  it('is on by default and off for a user false or a value that is not a boolean', () => {
    expect(fileCreationSwitchedOn()).toBe(true);
    settings.user['tools.createFilesEnabled'] = 1;
    expect(fileCreationSwitchedOn()).toBe(false);
    settings.user['tools.createFilesEnabled'] = false;
    expect(fileCreationSwitchedOn()).toBe(false);
    settings.user['tools.createFilesEnabled'] = true;
    expect(fileCreationSwitchedOn()).toBe(true);
  });

  it('is not turned back on by a workspace value', () => {
    settings.user['tools.createFilesEnabled'] = false;
    settings.repository['tools.createFilesEnabled'] = true;
    expect(fileCreationSwitchedOn()).toBe(false);
  });
});

describe('clawAI.chat.useRuntimeV2', () => {
  it('is on by default, off for a user false, and ignores bad or repository values', () => {
    expect(runtimeChatEnabled()).toBe(true);
    settings.repository['chat.useRuntimeV2'] = false;
    expect(runtimeChatEnabled()).toBe(true);
    settings.user['chat.useRuntimeV2'] = 'false';
    expect(runtimeChatEnabled()).toBe(true);
    settings.user['chat.useRuntimeV2'] = false;
    expect(runtimeChatEnabled()).toBe(false);
  });

  it('declares the same default in the manifest as the code uses', () => {
    const declared = manifest.contributes.configuration.properties['clawAI.chat.useRuntimeV2'];

    expect(declared).toMatchObject({ default: RUNTIME_ENGINE_ON_BY_DEFAULT });
  });
});
