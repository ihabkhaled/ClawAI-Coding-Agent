import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  trusted: true,
  settings: {},
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showWarningMessage: vi.fn() },
  workspace: {
    get isTrusted() {
      return host.trusted;
    },
    workspaceFolders: undefined,
    getConfiguration: () => ({
      get: () => undefined,
      inspect: (key: string) => (key === 'permissionMode' ? host.settings : undefined),
      update: async () => undefined,
    }),
  },
}));

import { bypassableApprovals, bypassActive } from '../../src/core/bypass-permissions';
import { webText } from '../../src/core/web-text';
import {
  ConfigurationService,
  usePermissionChoiceStore,
} from '../../src/services/configuration-service';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import { enforcedModeOf } from '../../src/services/runtime-studio-helpers';
import { confirmSafeEdits } from '../../src/services/safe-edit-confirmation';
import { SessionControlService } from '../../src/services/session-control-service';

import type { PermissionMode } from '../../src/core/permission-policy.types';
import type { ProjectPolicy } from '../../src/core/policy-v2';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

interface Setup {
  readonly project?: Partial<ProjectPolicy>;
  readonly organization?: Record<string, unknown>;
  readonly accept?: boolean;
}

/** The editor's real wiring: settings reader, session control and tool policy. */
function editor(setup: Setup = {}) {
  const configuration = new ConfigurationService();
  const prompts = vi.fn(async (_input: { kind: string; title: string }) => setup.accept ?? true);
  const cards = vi.fn(async () => true);
  const state = {
    update: () => undefined,
    snapshot: {
      organizationPolicy: (setup.organization ?? {}) as
        { minimumPermissionMode: 'AUTONOMOUS_SCOPED' } | undefined,
    },
  };
  const session = new SessionControlService(state, configuration, { request: prompts });
  const tools = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace-that-is-not-there',
      mode: () => enforcedModeOf(configuration),
      workspaceTrusted: () => host.trusted,
      userPresent: () => true,
      organizationPolicy: () => setup.organization ?? {},
      approve: cards,
    },
    {
      load: async () => ({
        deniedEffects: [],
        maximumRisk: 'R4' as const,
        requireApproval: [],
        rules: [],
        ...setup.project,
      }),
    },
  );
  return { configuration, session, tools, prompts, cards };
}

async function inMode(mode: PermissionMode, setup: Setup = {}) {
  const app = editor(setup);
  await app.session.selectPermissionMode(mode);
  app.prompts.mockClear();
  return app;
}

let sequence = 0;
function call(
  toolName: string,
  operation: string,
  args: ToolInvocation['arguments'] = {},
): ToolInvocation {
  sequence += 1;
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:mode:${String(sequence)}`,
    runId: `runtime:mode-${String(sequence)}`,
    turnId: 'turn:mode',
    toolName,
    operation,
    arguments: args,
    targetId: 'target:workspace',
    manifestHash: `sha256:${'a'.repeat(64)}`,
    requestedAt: '2026-12-29T00:00:00.000Z',
  } as unknown as ToolInvocation;
}

type App = Awaited<ReturnType<typeof inMode>>;

/** 'run' without a question, 'ask' the person, or 'no'. */
async function outcome(asked: () => number, allowed: () => Promise<boolean>): Promise<string> {
  const before = asked();
  const yes = await allowed();
  if (asked() > before) return 'ask';
  return yes ? 'run' : 'no';
}

const command = (app: App) =>
  outcome(
    () => app.prompts.mock.calls.length,
    () => app.session.authorize('commandExecution', ['npm test']),
  );

const edit = (app: App, path: string) =>
  outcome(
    () => app.prompts.mock.calls.length,
    () =>
      confirmSafeEdits(
        { stage: () => 'preview' },
        app.session,
        [{ path, before: 'a', after: 'b' }],
        'change',
      ).then((answer) => answer.approved),
  );

const tool = (app: App, invocation: ToolInvocation) =>
  outcome(
    () => app.cards.mock.calls.length,
    () => app.tools.evaluate(invocation).then((answer) => answer.decision === 'allow'),
  );

async function behaviour(app: App) {
  return {
    command: await command(app),
    edit: await edit(app, 'src/a.ts'),
    protectedEdit: await edit(app, '.vscode/settings.json'),
    read: await tool(app, call('workspace.files', 'read', { path: 'a.ts' })),
    write: await tool(app, call('workspace.files', 'create', { path: 'a.ts', content: 'x' })),
    run: await tool(
      app,
      call('workspace.command', 'run', { executable: 'npm', arguments: ['test'] }),
    ),
    push: await tool(app, call('workspace.git', 'push')),
    remove: await tool(app, call('workspace.files', 'delete', { path: 'a.ts' })),
  };
}

beforeEach(() => {
  host.trusted = true;
  host.settings = {};
  const store = new Map<string, unknown>();
  usePermissionChoiceStore({
    get: (key) => store.get(key),
    update: async (key, value) => {
      store.set(key, value);
    },
  });
});

describe('every permission mode changes what happens', () => {
  it('Plan changes nothing', async () => {
    expect(await behaviour(await inMode('PLAN'))).toEqual({
      command: 'no',
      edit: 'no',
      protectedEdit: 'no',
      read: 'run',
      write: 'no',
      run: 'no',
      push: 'no',
      remove: 'no',
    });
  });

  it('Ask asks for everything except reading ordinary workspace files', async () => {
    expect(await behaviour(await inMode('ASK'))).toEqual({
      command: 'ask',
      edit: 'ask',
      protectedEdit: 'ask',
      read: 'run',
      write: 'ask',
      run: 'ask',
      push: 'ask',
      remove: 'ask',
    });
  });

  it('Auto Edit applies edits and asks for the rest', async () => {
    expect(await behaviour(await inMode('AUTO_EDIT'))).toEqual({
      command: 'ask',
      edit: 'run',
      protectedEdit: 'ask',
      read: 'run',
      write: 'run',
      run: 'ask',
      push: 'ask',
      remove: 'ask',
    });
  });

  it('Autonomous also runs tool commands', async () => {
    expect(await behaviour(await inMode('AUTONOMOUS_SCOPED'))).toEqual({
      command: 'ask',
      edit: 'run',
      protectedEdit: 'ask',
      read: 'run',
      write: 'run',
      run: 'run',
      push: 'ask',
      remove: 'ask',
    });
  });

  it('Bypass asks only before a delete', async () => {
    expect(await behaviour(await inMode('BYPASS_PERMISSIONS'))).toEqual({
      command: 'run',
      edit: 'run',
      protectedEdit: 'run',
      read: 'run',
      write: 'run',
      run: 'run',
      push: 'run',
      remove: 'ask',
    });
  });
});

describe('Bypass permissions', () => {
  it('writes a protected file and follows web text without asking', async () => {
    const app = await inMode('BYPASS_PERMISSIONS');
    const invocation = call('workspace.files', 'create', {
      path: '.vscode/settings.json',
      content: '{}',
    });
    webText.mark(invocation.runId, undefined);
    expect(await tool(app, invocation)).toBe('run');
    expect(() => {
      app.tools.consumeCapability(invocation);
    }).not.toThrow();
    expect(await app.session.authorize('webTextFinalDiff')).toBe(true);
    expect(await app.session.authorize('externalFinalDiff')).toBe(true);
    expect(app.prompts).not.toHaveBeenCalled();
  });

  it('warns once when switched on, and a refusal leaves the old mode', async () => {
    const refused = editor({ accept: false });
    expect(await refused.session.selectPermissionMode('BYPASS_PERMISSIONS')).toBe(false);
    expect(refused.configuration.read().permissionMode).toBe('ASK');

    const accepted = editor();
    await accepted.session.selectPermissionMode('AUTONOMOUS_SCOPED');
    await accepted.session.selectPermissionMode('BYPASS_PERMISSIONS');
    await accepted.session.selectPermissionMode('BYPASS_PERMISSIONS');
    const titles = accepted.prompts.mock.calls.map(([input]) => input.title);
    expect(titles.filter((title) => title === 'Enable Bypass permissions')).toHaveLength(1);
  });

  it('cannot be switched on by a workspace settings file', () => {
    host.settings = { workspaceValue: 'BYPASS_PERMISSIONS' };
    expect(new ConfigurationService().read().permissionMode).toBe('ASK');
  });

  it('takes effect from the user settings only after the warning', async () => {
    host.settings = { globalValue: 'BYPASS_PERMISSIONS' };
    const app = editor();
    expect(app.configuration.read().permissionMode).toBe('ASK');
    await app.session.settingsPermissionChanged(false);
    expect(app.prompts).toHaveBeenCalledTimes(1);
    expect(app.configuration.read().permissionMode).toBe('BYPASS_PERMISSIONS');
    await app.session.settingsPermissionChanged(false);
    expect(app.prompts).toHaveBeenCalledTimes(1);
    host.settings = { globalValue: 'ASK' };
    await app.session.settingsPermissionChanged(true);
    expect(app.configuration.read().permissionMode).toBe('ASK');
  });

  it('remembers a declined warning until the setting changes, and holds no run behind it', async () => {
    host.settings = { globalValue: 'BYPASS_PERMISSIONS' };
    const app = editor({ accept: false });
    await app.session.settingsPermissionChanged(false);
    await app.session.settingsPermissionChanged(false);
    await app.session.settingsPermissionChanged(true);
    expect(app.prompts).toHaveBeenCalledTimes(1);
    host.settings = { globalValue: 'ASK' };
    await app.session.settingsPermissionChanged(true);
    host.settings = { globalValue: 'BYPASS_PERMISSIONS' };
    const waiting = app.session.settingsPermissionChanged(true);
    await expect(app.session.capture()).resolves.toBeDefined();
    await waiting;
    expect(app.prompts).toHaveBeenCalledTimes(2);
  });

  it('respects Workspace Trust', async () => {
    const app = await inMode('BYPASS_PERMISSIONS');
    host.trusted = false;
    expect(await command(app)).toBe('no');
    expect(await tool(app, call('workspace.files', 'create', { path: 'a' }))).toBe('no');
    expect(bypassActive('BYPASS_PERMISSIONS', undefined, false)).toBe(false);
  });

  it('is ruled out by any organization ceiling', async () => {
    const organization = { minimumPermissionMode: 'AUTONOMOUS_SCOPED' };
    const app = await inMode('BYPASS_PERMISSIONS', { organization });
    expect(app.configuration.read().permissionMode).toBe('AUTONOMOUS_SCOPED');
    expect(await tool(app, call('workspace.git', 'push'))).toBe('ask');
    expect(bypassActive('BYPASS_PERMISSIONS', organization, true)).toBe(false);
  });

  it('keeps written denies and written questions', async () => {
    const app = await inMode('BYPASS_PERMISSIONS', {
      project: {
        deniedEffects: ['publication'],
        requireApproval: ['destructive'],
      },
    });
    expect(await tool(app, call('workspace.git', 'push'))).toBe('no');
    expect(await tool(app, call('workspace.files', 'delete', { path: 'a' }))).toBe('ask');
    const organized = await inMode('BYPASS_PERMISSIONS', {
      organization: { requireApproval: ['publication'] },
    });
    expect(await tool(organized, call('workspace.git', 'push'))).toBe('ask');
  });

  it('answers the second question a tool asks, only while it is on', async () => {
    const request = vi.fn(async () => false);
    const input = { kind: 'runtimeEffect', title: 't', message: 'm' } as const;
    expect(await bypassableApprovals({ request }, () => true).request(input)).toBe(true);
    expect(request).not.toHaveBeenCalled();
    expect(await bypassableApprovals({ request }, () => false).request(input)).toBe(false);
    expect(request).toHaveBeenCalledOnce();
  });
});
