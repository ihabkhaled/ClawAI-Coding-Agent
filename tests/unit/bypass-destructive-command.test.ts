import { describe, expect, it, vi } from 'vitest';

import { decidePermission } from '../../src/core/permission-policy';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';

import type { PermissionMode } from '../../src/core/permission-policy.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

function adapter(mode: PermissionMode, userPresent = true) {
  const approve = vi.fn(async () => false);
  const policy = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace-that-is-not-there',
      mode: () => mode,
      workspaceTrusted: () => true,
      userPresent: () => userPresent,
      organizationPolicy: () => ({}),
      protectedPaths: () => [],
      approve,
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules: [] }),
    },
  );
  return { policy, approve };
}

const call = (toolName: string, operation: string, args: object): ToolInvocation =>
  ({
    schemaVersion: '2.0',
    invocationId: 'invocation-1',
    runId: 'run-00000001',
    toolName,
    operation,
    targetId: 'target:workspace',
    arguments: args,
  }) as unknown as ToolInvocation;

describe('a destructive command under Bypass', () => {
  it.each([
    ['workspace.command', 'run', { executable: 'rm', arguments: ['-rf', 'x'], cwd: '.' }],
    ['workspace.shell', 'run', { script: 'sudo apt-get update' }],
    ['workspace.git', 'push', { refspec: '+main' }],
  ])('%s is put to the person', async (tool, operation, args) => {
    const { policy, approve } = adapter('BYPASS_PERMISSIONS');
    await expect(policy.evaluate(call(tool, operation, args))).resolves.toMatchObject({
      decision: 'deny',
      code: 'USER_DENIED',
    });
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('is refused while nobody is there to answer', async () => {
    const { policy, approve } = adapter('BYPASS_PERMISSIONS', false);
    await expect(
      policy.evaluate(call('workspace.shell', 'run', { script: 'rm -rf x' })),
    ).resolves.toMatchObject({ code: 'FRESH_USER_PRESENCE_REQUIRED' });
    expect(approve).not.toHaveBeenCalled();
  });

  it('leaves an ordinary command running unasked', async () => {
    const { policy, approve } = adapter('BYPASS_PERMISSIONS');
    await expect(
      policy.evaluate(
        call('workspace.command', 'run', { executable: 'npm', arguments: ['test'], cwd: '.' }),
      ),
    ).resolves.toMatchObject({ decision: 'allow' });
    expect(approve).not.toHaveBeenCalled();
  });

  it.each([
    ['rm: remove the build: rm -rf build', 'ask'],
    ['install: sudo make install', 'ask'],
    ['test: npm test', 'allow'],
    ['remove old files: npm run clean', 'allow'],
  ])('reads the older path line %j', (line, outcome) => {
    expect(
      decidePermission({
        agentMode: 'AUTO',
        operation: 'commandExecution',
        permissionMode: 'BYPASS_PERMISSIONS',
        sensitive: false,
        trusted: true,
        commands: [line],
      }).outcome,
    ).toBe(outcome);
  });
});
