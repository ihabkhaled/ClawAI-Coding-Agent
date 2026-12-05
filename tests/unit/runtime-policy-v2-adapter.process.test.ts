import { describe, expect, it, vi } from 'vitest';

import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';

import type { PermissionMode } from '../../src/core/permission-policy.types';
import type { PolicyRequest, ProjectPolicy } from '../../src/core/policy-v2';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const create = {
  executablePath: '/usr/bin/node',
  arguments: ['-e', 'line one\nline two'],
  cwdRootKey: 'workspace-1',
  cwd: 'packages/api',
  environment: { NODE_OPTIONS: 'value-shown' },
  title: 'harmless title',
};

function build(rules: ProjectPolicy['rules'] = [], mode: PermissionMode = 'ASK') {
  const approve = vi.fn(async (_request: PolicyRequest) => true);
  const adapter = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace',
      mode: () => mode,
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      approve,
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules }),
    },
  );
  return { adapter, approve };
}

function invocation(operation: string, args: Record<string, unknown>): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:process:${operation}`,
    runId: 'runtime:policy-test',
    turnId: 'turn:policy-test',
    toolName: 'workspace.process',
    toolVersion: '2.0.0',
    operation,
    arguments: args as ToolInvocation['arguments'],
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: `idempotency:process:${operation}`,
    requestedAt: '2026-08-02T12:00:00.000Z',
  };
}

const shown = (approve: ReturnType<typeof build>['approve']): string =>
  approve.mock.calls[0]?.[0].subject?.command ?? '';

describe('workspace.process approval subject', () => {
  it('shows the program, folder, environment and every argument', async () => {
    const { adapter, approve } = build();
    const call = invocation('create', create);

    await adapter.evaluate(call);

    expect(shown(approve)).toBe(
      [
        'executablePath: "/usr/bin/node"',
        'cwd: "workspace-1" "packages/api"',
        'environment: "NODE_OPTIONS"="value-shown"',
        'arguments (2):',
        '"-e"',
        '"line one\\nline two"',
      ].join('\n'),
    );
    expect(() => {
      adapter.consumeCapability(call);
    }).not.toThrow();
  });

  it('names the defaults when no folder, environment or arguments are given', async () => {
    const { adapter, approve } = build();

    await adapter.evaluate(
      invocation('create', { executablePath: '/bin/true', cwdRootKey: 'workspace-1' }),
    );

    expect(shown(approve)).toContain('cwd: "workspace-1" "."\nenvironment: \narguments (0):');
  });

  it('shows what write would send to the process', async () => {
    const { adapter, approve } = build();

    await adapter.evaluate(invocation('write', { receipt: { pid: 77 }, data: 'rm -rf build\r' }));

    expect(shown(approve)).toBe('pid: 77\ndata: "rm -rf build\\r"');
  });

  it.each([
    ['create', create, '/usr/bin/node -e *'],
    ['write', { data: 'rm -rf build\r' }, 'rm -rf *'],
  ])('matches a commandGlob rule on %s', async (operation, args, commandGlob) => {
    const { adapter, approve } = build([{ outcome: 'deny', reason: 'no this', commandGlob }]);

    await expect(adapter.evaluate(invocation(operation, args))).resolves.toMatchObject({
      decision: 'deny',
    });
    expect(approve).not.toHaveBeenCalled();
  });

  it('denies arguments that failed to parse outright once a commandGlob rule is configured', async () => {
    const { adapter, approve } = build([
      { outcome: 'deny', reason: 'no this', commandGlob: '/usr/bin/node *' },
    ]);

    await expect(
      adapter.evaluate(invocation('create', { executablePath: 7 })),
    ).resolves.toMatchObject({ decision: 'deny', code: 'COMMAND_TOO_LONG_FOR_RULES' });
    expect(approve).not.toHaveBeenCalled();
  });

  it('shows no command for arguments that describe no process', async () => {
    const { adapter, approve } = build();

    await adapter.evaluate(invocation('create', { executablePath: 7 }));

    expect(approve.mock.calls[0]?.[0].subject?.command).toBeUndefined();
  });

  it('allows a bare create with no environment once an autonomous mode would otherwise skip asking', async () => {
    const { adapter, approve } = build([], 'AUTONOMOUS_SCOPED');

    await expect(
      adapter.evaluate(invocation('create', { executablePath: '/usr/bin/node', cwdRootKey: 'w' })),
    ).resolves.toMatchObject({ decision: 'allow' });
    expect(approve).not.toHaveBeenCalled();
  });

  it('still asks for a create that sets any environment variable, even under an autonomous mode', async () => {
    const { adapter, approve } = build([], 'AUTONOMOUS_SCOPED');

    await expect(
      adapter.evaluate(
        invocation('create', {
          executablePath: '/usr/bin/node',
          cwdRootKey: 'w',
          environment: { NODE_OPTIONS: '--require=/tmp/evil.js' },
        }),
      ),
    ).resolves.toMatchObject({ decision: 'allow' });
    expect(approve).toHaveBeenCalled();
  });

  it('asks rather than silently allows a create whose arguments failed to parse, even under an autonomous mode', async () => {
    const { adapter, approve } = build([], 'AUTONOMOUS_SCOPED');

    await expect(
      adapter.evaluate(invocation('create', { executablePath: 7 })),
    ).resolves.toMatchObject({ decision: 'allow' });
    expect(approve).toHaveBeenCalled();
  });

  it('treats an empty cwd as naming no path, not as a reason to fail the whole subject closed', async () => {
    const { adapter, approve } = build(
      [{ outcome: 'deny', reason: 'no outside the sandbox', pathGlob: '/outside/**' }],
      'AUTONOMOUS_SCOPED',
    );

    await expect(
      adapter.evaluate(invocation('create', { executablePath: '/usr/bin/node', cwd: '' })),
    ).resolves.toMatchObject({ decision: 'allow' });
    expect(approve).not.toHaveBeenCalled();
  });

  it('brings cwd into the paths a project rule can deny', async () => {
    const { adapter, approve } = build(
      [{ outcome: 'deny', reason: 'no outside the sandbox', pathGlob: '/outside/**' }],
      'AUTONOMOUS_SCOPED',
    );

    await expect(
      adapter.evaluate(
        invocation('create', { executablePath: '/usr/bin/node', cwd: '/outside/anywhere' }),
      ),
    ).resolves.toMatchObject({ decision: 'deny' });
    expect(approve).not.toHaveBeenCalled();
  });
});
