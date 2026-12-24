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
      }),
    }),
  },
}));

import { DEFAULT_TOOL_LIMITS } from '../../src/core/tool-limits';
import { currentToolLimits } from '../../src/services/tool-limit-settings';

describe('currentToolLimits', () => {
  beforeEach(() => {
    settings.user = {};
    settings.repository = {};
  });

  it('is the defaults when nothing is set', () => {
    expect(currentToolLimits()).toEqual(DEFAULT_TOOL_LIMITS);
  });

  it('reads the user value at each call', () => {
    settings.user['limits.searchTimeoutSeconds'] = 60;
    expect(currentToolLimits().searchTimeoutMs).toBe(60_000);
    settings.user['limits.searchTimeoutSeconds'] = 30;
    expect(currentToolLimits().searchTimeoutMs).toBe(30_000);
  });

  it('ignores a value that only the repository sets', () => {
    settings.repository['limits.searchMaxFiles'] = 50_000;
    settings.repository['limits.commandMaxTimeoutSeconds'] = 7_200;
    expect(currentToolLimits()).toEqual(DEFAULT_TOOL_LIMITS);
  });

  it('falls back to the default for a bad user value', () => {
    settings.user['limits.listMaxEntries'] = 999_999;
    settings.user['limits.globMaxResults'] = 'many';
    expect(currentToolLimits().listMaxEntries).toBe(400);
    expect(currentToolLimits().globMaxResults).toBe(500);
  });
});
