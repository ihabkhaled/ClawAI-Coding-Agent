import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

const state = vi.hoisted(() => ({
  global: new Map<string, unknown>(),
  workspace: new Map<string, unknown>(),
}));

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  l10n: { t: (message: string) => message },
  workspace: {
    workspaceFolders: undefined,
    getConfiguration: () => ({
      get: (key: string) => state.workspace.get(key) ?? state.global.get(key),
      inspect: (key: string) => ({
        globalValue: state.global.get(key),
        workspaceValue: state.workspace.get(key),
      }),
      update: vi.fn(),
    }),
  },
}));

import { parseHeadlessArgs } from '../../src/headless/headless-args';
import {
  ConfigurationService,
  pickedModelEffort,
  usePermissionChoiceStore,
} from '../../src/services/configuration-service';

const picked = (): unknown => pickedModelEffort(vscode.workspace.getConfiguration('clawAI'));

describe('model effort is its own control, apart from the run size', () => {
  beforeEach(() => {
    state.global.clear();
    state.workspace.clear();
  });
  afterEach(() => {
    usePermissionChoiceStore(undefined);
  });

  it('keeps the full run budget and sends no effort by default', () => {
    const read = new ConfigurationService().read();

    expect(read.effortMode).toBe('ULTRA');
    expect(read.modelEffort).toBeUndefined();
  });

  it('changes only its own value', () => {
    state.global.set('modelEffort', 'MINIMAL');
    expect(new ConfigurationService().read()).toMatchObject({
      effortMode: 'ULTRA',
      modelEffort: 'MINIMAL',
    });

    state.global.set('effortMode', 'LOW');
    state.global.delete('modelEffort');
    expect(new ConfigurationService().read().modelEffort).toBeUndefined();
  });

  it('ignores an unknown level', () => {
    state.global.set('modelEffort', 'ULTRA');
    expect(picked()).toBeUndefined();
  });

  it('does not take a folder level nobody agreed to', () => {
    usePermissionChoiceStore({ get: () => undefined, update: vi.fn() });
    state.workspace.set('modelEffort', 'MAX');
    expect(picked()).toBeUndefined();

    state.global.set('modelEffort', 'HIGH');
    expect(picked()).toBe('HIGH');
  });

  it('has its own headless flag that never sets the run budget', () => {
    const parsed = parseHeadlessArgs(['-p', 'x', '--model-effort', 'high'], {}, path.resolve('/w'));
    if (parsed.kind !== 'run') throw new Error(parsed.kind);

    expect(parsed.invocation.modelEffort).toBe('HIGH');
    expect(parsed.invocation.effort).toBeUndefined();
    expect(
      parseHeadlessArgs(['-p', 'x', '--model-effort', 'ultra'], {}, path.resolve('/w')).kind,
    ).not.toBe('run');
  });
});
