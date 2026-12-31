import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => {
  const value: { settings: Record<string, Record<string, unknown>> } = { settings: {} };
  return value;
});

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: {
    isTrusted: true,
    getConfiguration: () => ({ inspect: (key: string) => host.settings[key] }),
  },
  window: { showWarningMessage: vi.fn() },
}));

import { bypassActive } from '../../src/core/bypass-permissions';
import { decidePermission } from '../../src/core/permission-policy';
import { commandOutput, editDiff } from '../../src/core/tool-detail';
import {
  guardGitPrograms,
  guardGitSpawn,
  useGitProgramBaselines,
} from '../../src/infrastructure/git-program-baseline';
import { settingsAskBypass } from '../../src/services/configuration-permission';
import { coordinatorSafeEdits } from '../../src/services/coordinator-safe-edits';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import { SessionControlService } from '../../src/services/session-control-service';

import type { AgentMode } from '../../src/core/agent-mode.types';
import type { PermissionMode, PermissionOperation } from '../../src/core/permission-policy.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const snapshot = vi.hoisted(() => ({ changed: ['hooks/pre-commit'] as string[] }));

vi.mock('../../src/infrastructure/git-program-snapshot', () => ({
  gitProgramKeys: () => ['repo'],
  gitProgramSnapshot: () => ({
    entries: Object.fromEntries(snapshot.changed.map((name) => [name, 'new'])),
  }),
}));

const call = (toolName: string, operation: string, args: object): ToolInvocation => ({
  schemaVersion: '2.0',
  invocationId: 'invocation:findings',
  runId: 'runtime:findings',
  turnId: 'turn:findings',
  toolName,
  toolVersion: '1.0.0',
  operation,
  arguments: args as ToolInvocation['arguments'],
  targetId: 'target:workspace',
  epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
  idempotencyKey: 'idempotency:findings',
  requestedAt: '2026-12-29T08:00:00.000Z',
});

function adapter(mode: PermissionMode, organization: unknown) {
  const approve = vi.fn(async () => true);
  const policy = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace-that-is-not-there',
      mode: () => mode,
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => organization,
      protectedPaths: () => [],
      approve,
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules: [] }),
    },
  );
  return { policy, approve };
}

function session(
  permissionMode: PermissionMode,
  options: {
    agentMode?: AgentMode;
    organization?: unknown;
    projectAsks?: readonly string[];
  } = {},
) {
  const request = vi.fn(async (_input: { kind: string }) => true);
  const service = new SessionControlService(
    {
      snapshot: { organizationPolicy: options.organization ?? {} },
      update: () => undefined,
    } as never,
    {
      read: () => ({ agentMode: options.agentMode ?? 'AUTO', permissionMode }),
      outputStyle: () => 'default',
    } as never,
    { request },
    undefined,
    async () => options.projectAsks ?? [],
  );
  return { service, request };
}

/** A write through the window's one reviewed-edit service. */
function edits(before: string | null, after: string | null, mode: PermissionMode = 'AUTO_EDIT') {
  const { service, request } = session(mode);
  const write = vi.fn(async () => true);
  const safeEdits = coordinatorSafeEdits(
    {
      isTrusted: () => true,
      preview: async () => ({
        workspaceFolderUri: '',
        previews: [{ path: 'src/a.txt', before, after }],
      }),
      applyAtomically: write,
    },
    { stage: () => 'preview-1' } as never,
    service,
    { editReview: { attach: () => undefined }, runs: {}, backendTools: {} } as never,
  );
  const operation = after === null ? 'delete' : before === null ? 'create' : 'update';
  const file =
    after === null
      ? { path: 'src/a.txt', operation }
      : { path: 'src/a.txt', operation, content: after };
  const apply = (held?: SessionControlService) =>
    safeEdits.previewAndApply(
      { summary: 's', files: [file], commands: [] } as never,
      undefined,
      held,
    );
  return { apply, request, service };
}

beforeEach(() => {
  host.settings = {};
});

describe('1: an unknown organization policy', () => {
  it('rules Bypass out', () => {
    expect(bypassActive('BYPASS_PERMISSIONS', undefined, true)).toBe(false);
    expect(bypassActive('BYPASS_PERMISSIONS', { minimumPermissionMode: null }, true)).toBe(true);
  });

  it('asks in the runtime adapter and the older engine', async () => {
    const { policy, approve } = adapter('BYPASS_PERMISSIONS', undefined);
    await policy.evaluate(call('workspace.git', 'push', {}));
    expect(approve).toHaveBeenCalledTimes(1);

    const request = vi.fn(async () => true);
    const service = new SessionControlService(
      { snapshot: {}, update: () => undefined } as never,
      { read: () => ({ agentMode: 'AUTO', permissionMode: 'BYPASS_PERMISSIONS' }) } as never,
      { request },
    );
    await service.authorize('commandExecution');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('2: trust under Bypass', () => {
  it('is never written to the git program baseline', async () => {
    const saved = new Map<string, Readonly<Record<string, string>>>([['repo', {}]]);
    const ask = vi.fn(async () => false);
    let bypass = true;
    useGitProgramBaselines(
      { get: (key) => saved.get(key), set: (key, value) => void saved.set(key, value) },
      ask,
      () => bypass,
    );
    await guardGitPrograms('folder');
    await guardGitSpawn('git', ['config', '--list'], 'folder');
    expect(saved.get('repo')).toEqual({});

    bypass = false;
    await expect(guardGitPrograms('folder')).rejects.toThrow('Git was not run');
    useGitProgramBaselines(undefined);
  });

  it('is read from the enforced mode by the git check and not by the desktop feature', () => {
    expect(readFileSync('src/extension.ts', 'utf8')).toContain('bypassInForce(');
    expect(readFileSync('src/services/features/desktop-screen-feature.ts', 'utf8')).not.toContain(
      'bypassInForce(',
    );
    expect(readFileSync('src/services/runtime-studio-helpers.ts', 'utf8')).toMatch(
      /function bypassInForce[\s\S]{0,300}enforcedModeOf\(configuration\)/u,
    );
  });
});

describe('3a: a delete on the older run path under Bypass', () => {
  it('reaches the person, and a refusal changes nothing', async () => {
    const { apply, request, service } = edits('old\n', null, 'BYPASS_PERMISSIONS');
    request.mockResolvedValue(false);
    await expect(apply(service)).resolves.toMatchObject({ applied: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0]).toMatchObject({ kind: 'deleteFinalDiff' });
  });
});

describe('3: Auto Edit', () => {
  it('asks before a delete', async () => {
    const { apply, request, service } = edits('old\n', null);
    await apply(service);
    expect(request.mock.calls[0]?.[0]).toMatchObject({ kind: 'deleteFinalDiff' });
  });

  it.each([
    ['organization', { organization: { requireApproval: ['workspace-write'] } }, 'finalDiff'],
    ['project', { projectAsks: ['workspace-write'] }, 'finalDiff'],
    ['project', { projectAsks: ['local-mutation'] }, 'commandExecution'],
    ['organization', { organization: { requireApproval: ['destructive'] } }, 'deleteFinalDiff'],
  ] as const)('keeps a written %s question (%j)', async (_who, options, operation) => {
    for (const mode of ['AUTO_EDIT', 'AUTONOMOUS_SCOPED', 'BYPASS_PERMISSIONS'] as const) {
      const { service, request } = session(mode, options);
      await service.authorize(operation);
      expect(request).toHaveBeenCalledTimes(1);
    }
  });
});

// The older (non Runtime V2) path: a planned command is only local-mutation, and a
// delete preview that is protected or external is only workspace-write. Bypass must
// still ask whenever a written requireApproval names an effect the operation can have.
describe('3b: written questions on the older run path under Bypass', () => {
  const effects = [
    'elevation',
    'network-write',
    'production',
    'publication',
    'destructive',
  ] as const;
  const writers = [
    ['organization', (effect: string) => ({ organization: { requireApproval: [effect] } })],
    ['project', (effect: string) => ({ projectAsks: [effect] })],
  ] as const;

  it.each(
    writers.flatMap(([who, options]) => effects.map((effect) => [who, effect, options] as const)),
  )('asks in Bypass for %s requireApproval %s before a command', async (_who, effect, options) => {
    const { service, request } = session('BYPASS_PERMISSIONS', options(effect));
    await expect(service.authorize('commandExecution', ['git push origin main'])).resolves.toBe(
      true,
    );
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0]).toMatchObject({ kind: 'commandExecution' });
  });

  // A delete is destructive whatever its preview is filed under: protected and
  // external-folder deletes are only workspace-write in OPERATION_EFFECTS, so a
  // written 'destructive' question has to reach the person for them too.
  it.each(
    writers.flatMap(([who, options]) =>
      (['protectedFinalDiff', 'externalFinalDiff'] as const).map(
        (operation) => [who, operation, options] as const,
      ),
    ),
  )(
    'asks in Bypass for %s requireApproval destructive before a %s delete',
    async (_who, operation, options) => {
      const { service, request } = session('BYPASS_PERMISSIONS', options('destructive'));
      await expect(service.authorize(operation, ['src/a.txt'])).resolves.toBe(true);
      expect(request).toHaveBeenCalledTimes(1);
      expect(request.mock.calls[0]?.[0]).toMatchObject({ kind: operation });
    },
  );

  it.each(writers)(
    'does not ask in Bypass for a %s policy with no requireApproval',
    async (_who, options) => {
      const { service, request } = session('BYPASS_PERMISSIONS', options('unrelated'));
      const plain = session('BYPASS_PERMISSIONS', { organization: {}, projectAsks: [] });
      await expect(service.authorize('commandExecution', ['git push origin main'])).resolves.toBe(
        true,
      );
      await expect(service.authorize('protectedFinalDiff', ['src/a.txt'])).resolves.toBe(true);
      await expect(service.authorize('externalFinalDiff', ['src/a.txt'])).resolves.toBe(true);
      expect(request).not.toHaveBeenCalled();
      await expect(plain.service.authorize('commandExecution', ['npm test'])).resolves.toBe(true);
      expect(plain.request).not.toHaveBeenCalled();
      await expect(plain.service.authorize('deleteFinalDiff', ['src/a.txt'])).resolves.toBe(true);
      expect(plain.request).toHaveBeenCalledTimes(1);
    },
  );
});

describe('4: a write that belongs to no run', () => {
  it.each(['AUTO_EDIT', 'AUTONOMOUS_SCOPED'] as const)('asks in %s', async (mode) => {
    const { apply, request } = edits(null, 'spec\n', mode);
    await apply();
    expect(request.mock.calls[0]?.[0]).toMatchObject({ kind: 'sessionlessFinalDiff' });
  });

  it('leaves a run its usual review', async () => {
    const { apply, request, service } = edits(null, 'text\n');
    await apply(service);
    expect(request).not.toHaveBeenCalled();
  });
});

describe('5: an organization trust list', () => {
  it.each(['commands', 'domains'])('keeps the Bypass guards (%s)', async (list) => {
    const trust = { repositories: [], commands: [], domains: [], [list]: [['only.this*']] };
    const { policy, approve } = adapter('BYPASS_PERMISSIONS', { trust });
    await policy.evaluate(
      call('workspace.process', 'create', {
        executablePath: 'only.this',
        arguments: [],
        environment: { NODE_OPTIONS: '-r ./x' },
      }),
    );
    expect(approve).toHaveBeenCalledTimes(1);
  });
});

describe('6: the Plan agent', () => {
  it.each([
    'finalDiff',
    'deleteFinalDiff',
    'sessionlessFinalDiff',
    'externalFinalDiff',
    'protectedFinalDiff',
    'webTextFinalDiff',
  ] satisfies PermissionOperation[])('writes nothing (%s)', (operation) => {
    for (const permissionMode of ['AUTO_EDIT', 'BYPASS_PERMISSIONS'] as const) {
      expect(
        decidePermission({
          agentMode: 'PLAN',
          operation,
          permissionMode,
          sensitive: false,
          trusted: true,
        }),
      ).toEqual({ outcome: 'deny', reason: 'planReadOnly' });
    }
  });
});

describe('7: what a timeline row shows', () => {
  it.each(['DB_PASS', 'STRIPE_SK', 'MAIL_KEY', 'CI_TOKEN', 'APP_SECRET'])('masks %s', (name) => {
    const found = commandOutput({ stdout: `${name}=hunter2value`, stderr: '' });
    expect(found?.output).toBe(`${name}=[REDACTED]`);
    const quoted = commandOutput({ stdout: `export ${name}="two words"`, stderr: '' });
    expect(quoted?.output).not.toContain('words');
  });

  it('does not show the diff of a file the person keeps private', () => {
    const diff = editDiff(
      [
        {
          operation: { kind: 'create', path: 'notes/plan.md' },
          before: { kind: 'missing' },
          afterText: 'x',
        },
      ],
      (path) => path.startsWith('notes/'),
    );
    expect(diff).toMatchObject({ added: 1, lines: [] });
  });

  it('drops a line the size limit cut in half, so no value is left without its name', () => {
    const stdout = `DB_PASSWORD=${'s'.repeat(2_000_000)}\nlast line`;
    const found = commandOutput({ stdout, stderr: '' });
    expect(found?.output).toBe('last line');
  });
});

describe('8: a stored Bypass acceptance', () => {
  function store(values: Record<string, unknown>) {
    const map = new Map(Object.entries(values));
    return {
      get: (key: string) => map.get(key),
      update: async (key: string, value: unknown) => {
        if (value === undefined) map.delete(key);
        else map.set(key, value);
      },
      map,
    };
  }
  const accepted = 'clawAI.bypassPermissionsAccepted.v1';
  const choice = 'clawAI.permissionModeChoice.v1';

  it('is cleared when the setting is gone at startup', () => {
    const kept = store({ [accepted]: true });
    settingsAskBypass(kept, false);
    expect(kept.map.has(accepted)).toBe(false);
  });

  it('does not ask again over an explicit Ask', () => {
    host.settings.permissionMode = { globalValue: 'BYPASS_PERMISSIONS' };
    const kept = store({ [choice]: 'ASK' });
    expect(settingsAskBypass(kept as never, false)).toBe(false);
    expect(settingsAskBypass(kept as never, true)).toBe(false);
  });

  it('asks when the setting is switched on after a choice', () => {
    const kept = store({ [choice]: 'ASK' });
    settingsAskBypass(kept, false);
    host.settings.permissionMode = { globalValue: 'BYPASS_PERMISSIONS' };
    expect(settingsAskBypass(kept as never, true)).toBe(true);
  });

  it('does not ask while the workspace settings say Ask', () => {
    host.settings.permissionMode = {
      globalValue: 'BYPASS_PERMISSIONS',
      workspaceValue: 'ASK',
    };
    expect(settingsAskBypass(store({}) as never, false)).toBe(false);
  });
});
