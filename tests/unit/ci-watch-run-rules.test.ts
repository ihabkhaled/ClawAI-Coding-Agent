import { describe, expect, it, vi } from 'vitest';

import { CI_WATCH_RUN_RULES } from '../../src/core/ci-watch.constants';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

function adapter(approve: () => Promise<boolean>) {
  return new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace',
      mode: () => 'AUTONOMOUS_SCOPED',
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      approve,
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules: [] }),
    },
  );
}

function command(...args: string[]): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:${args.join(' ').slice(0, 60)}`,
    runId: 'runtime:ci-watch',
    turnId: 'turn:ci-watch',
    toolName: 'workspace.command',
    toolVersion: '2.0.0',
    operation: 'run',
    arguments: { executable: args[0] ?? '', arguments: args.slice(1) },
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:ci-watch',
    requestedAt: '2026-12-23T12:00:00.000Z',
  };
}

describe('the rules held over a CI fix run', () => {
  it.each([
    [['git', 'push', 'origin', 'feat/x']],
    [['sed', '-i', 's/a/b/', '.github/workflows/ci.yml']],
  ])('asks for %j even in the autonomous mode', async (args) => {
    const approve = vi.fn(async () => false);
    const policy = adapter(approve);
    policy.holdRules(CI_WATCH_RUN_RULES);
    await expect(policy.evaluate(command(...args))).resolves.toMatchObject({
      decision: 'deny',
      code: 'USER_DENIED',
    });
    expect(approve).toHaveBeenCalledOnce();
  });

  it.each([
    [['gh', 'pr', 'merge', '7', '--squash']],
    [['git', 'commit', '--no-verify', '-m', 'x']],
    [['git', '-c', 'core.hooksPath=/dev/null', 'commit']],
  ])('refuses %j without asking', async (args) => {
    const approve = vi.fn(async () => true);
    const policy = adapter(approve);
    policy.holdRules(CI_WATCH_RUN_RULES);
    await expect(policy.evaluate(command(...args))).resolves.toMatchObject({
      decision: 'deny',
      code: 'RUN_RULE_DENIED',
    });
    expect(approve).not.toHaveBeenCalled();
  });

  it('refuses a command too long to be matched whole', async () => {
    const policy = adapter(async () => true);
    policy.holdRules(CI_WATCH_RUN_RULES);
    await expect(policy.evaluate(command('git', 'x'.repeat(9_000), 'push'))).resolves.toMatchObject(
      { code: 'COMMAND_TOO_LONG_FOR_RULES' },
    );
  });

  it('leaves other commands alone and lets go when released', async () => {
    const approve = vi.fn(async () => true);
    const policy = adapter(approve);
    const release = policy.holdRules(CI_WATCH_RUN_RULES);
    await expect(policy.evaluate(command('npm', 'test'))).resolves.toMatchObject({
      decision: 'allow',
    });
    release();
    await policy.evaluate(command('git', 'push'));
    expect(approve).not.toHaveBeenCalled();
  });
});
