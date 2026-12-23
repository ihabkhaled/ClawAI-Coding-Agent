import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { evaluatePolicyV2 } from '../../src/core/policy-v2';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';

import type { AutoReviewPort } from '../../src/core/auto-review.types';
import type { PermissionMode } from '../../src/core/permission-policy.types';
import type { PolicyRequest, ProjectPolicy } from '../../src/core/policy-v2';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function workspace(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'claw-protected-'));
  roots.push(root);
  return root;
}

interface Setup {
  readonly mode?: PermissionMode;
  readonly answer?: boolean;
  readonly root?: string;
  readonly project?: Partial<ProjectPolicy>;
  readonly organization?: Record<string, unknown>;
  readonly additions?: readonly string[];
  readonly rootFolder?: (rootKey: string) => string | undefined;
}

function setup(options: Setup = {}) {
  const approve = vi.fn(async (_request: PolicyRequest) => options.answer ?? true);
  const adapter = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => options.root ?? 'D:/workspace-that-is-not-there',
      mode: () => options.mode ?? 'AUTONOMOUS_SCOPED',
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => options.organization,
      protectedPaths: () => options.additions ?? [],
      ...(options.rootFolder === undefined ? {} : { rootFolder: options.rootFolder }),
      approve,
    },
    {
      load: async () => ({
        deniedEffects: [],
        maximumRisk: 'R4',
        requireApproval: [],
        rules: [],
        ...options.project,
      }),
    },
  );
  return { adapter, approve };
}

let sequence = 0;

function call(
  toolName: string,
  operation: string,
  args: ToolInvocation['arguments'],
): ToolInvocation {
  sequence += 1;
  const id = String(sequence);
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:protected:${id}`,
    runId: 'runtime:protected-test',
    turnId: 'turn:protected-test',
    toolName,
    toolVersion: '2.0.0',
    operation,
    arguments: args,
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: `idempotency:protected:${id}`,
    requestedAt: '2026-12-23T12:00:00.000Z',
  };
}

const write = (target: string): ToolInvocation =>
  call('workspace.files', 'update', { rootKey: 'workspace-1', path: target, content: 'x' });

describe('a write to a protected file asks in every mode', () => {
  it.each([
    'ASK',
    'AUTO_EDIT',
    'AUTONOMOUS_SCOPED',
    'BYPASS_PERMISSIONS',
    'ENTERPRISE_LOCKED',
  ] as const)('%s', async (mode) => {
    const { adapter, approve } = setup({ mode });

    await expect(adapter.evaluate(write('.vscode/tasks.json'))).resolves.toEqual(
      expect.objectContaining({ decision: 'allow', code: 'PROTECTED_PATH_APPROVAL_REQUIRED' }),
    );
    expect(approve).toHaveBeenCalledOnce();
  });

  it('stays denied in Plan, without a question', async () => {
    const { adapter, approve } = setup({ mode: 'PLAN' });

    await expect(adapter.evaluate(write('.vscode/tasks.json'))).resolves.toMatchObject({
      decision: 'deny',
      code: 'PLAN_READ_ONLY',
    });
    expect(approve).not.toHaveBeenCalled();
  });

  it('is refused when the person says no', async () => {
    const { adapter } = setup({ answer: false });

    await expect(adapter.evaluate(write('.husky/pre-commit'))).resolves.toMatchObject({
      decision: 'deny',
      code: 'USER_DENIED',
    });
  });

  it('asks again for the next one: an earlier yes is never remembered', async () => {
    const { adapter, approve } = setup();

    await adapter.evaluate(write('.vscode/tasks.json'));
    await adapter.evaluate(write('.vscode/tasks.json'));

    expect(approve).toHaveBeenCalledTimes(2);
  });

  it('leaves an ordinary edit and a read of a protected file alone', async () => {
    const { adapter, approve } = setup();

    await expect(adapter.evaluate(write('src/app.ts'))).resolves.toMatchObject({
      decision: 'allow',
    });
    await expect(
      adapter.evaluate(
        call('workspace.files', 'read', { rootKey: 'workspace-1', path: '.vscode/tasks.json' }),
      ),
    ).resolves.toMatchObject({ decision: 'allow' });
    expect(approve).not.toHaveBeenCalled();
  });

  it.each([
    call('workspace.files', 'rename', { path: 'cfg', destination: '.vscode' }),
    call('workspace.files', 'rename', { path: '.npmrc', destination: 'x' }),
    call('workspace.files', 'create', { path: 'src/../.VSCODE./tasks.json' }),
    call('workspace.notebook', 'insert-cell', { path: '.clawai/n.ipynb', index: 0, source: 'x' }),
    call('workspace.command', 'run', {
      executable: 'node',
      arguments: ['tool.js', '--out', '.github/workflows/ci.yml'],
    }),
    call('workspace.planning', 'export', { output: { rootKey: 'r', path: '.claude/plan.md' } }),
    call('runtime.workflows', 'save', { name: 'x' }),
  ])('asks for $toolName $operation $arguments', async (invocation) => {
    const { adapter, approve } = setup();

    await adapter.evaluate(invocation);

    expect(approve).toHaveBeenCalledOnce();
  });

  it('names the protected files first on the card', async () => {
    const { adapter, approve } = setup();
    const operations = [{ path: 'a' }, { path: 'b' }, { path: 'c' }, { path: '.mcp.json' }];

    await adapter.evaluate(call('workspace.files', 'update', { transaction: { operations } }));

    expect(approve.mock.calls[0]?.[0].subject).toMatchObject({
      protectedPaths: ['.mcp.json'],
      paths: ['.mcp.json', 'a', 'b', 'c'],
    });
  });
});

describe('what a repository, an organization or a reviewer may do about it', () => {
  it('keeps a deny a deny, and lets no ask rule or trust list take the question over', async () => {
    const deny = setup({
      project: { rules: [{ pathGlob: '.vscode/*', outcome: 'deny', reason: 'never' }] },
    });
    await expect(deny.adapter.evaluate(write('.vscode/tasks.json'))).resolves.toMatchObject({
      decision: 'deny',
      code: 'PROJECT_RULE_DENIED',
    });

    const ask = setup({
      project: { rules: [{ pathGlob: '.vscode/*', outcome: 'ask', reason: 'look' }] },
      organization: { requireApproval: ['workspace-write'] },
    });
    await expect(ask.adapter.evaluate(write('.vscode/tasks.json'))).resolves.toMatchObject({
      code: 'PROTECTED_PATH_APPROVAL_REQUIRED',
    });
  });

  it('has no project field that could shorten the list', () => {
    const request = {
      runId: 'run',
      invocationHash: `sha256:${'0'.repeat(64)}`,
      mode: 'AUTONOMOUS_SCOPED',
      risk: 'R1',
      effect: 'workspace-write',
      reversible: true,
      scope: {
        accountId: 'a',
        backendOrigin: 'https://claw.local',
        workspaceId: 'w',
        targetId: 't',
        root: '/',
      },
      workspaceTrusted: true,
      userPresent: false,
      subject: { tool: 't', operation: 'o', protectedPaths: ['.vscode/x'] },
    };
    expect(evaluatePolicyV2(request)).toEqual({
      outcome: 'ask',
      code: 'PROTECTED_PATH_APPROVAL_REQUIRED',
      risk: 'R1',
      immutable: true,
    });
    expect(() => evaluatePolicyV2(request, { protectedPaths: [] })).toThrow();
  });

  it('tells the automatic reviewer that only a person may answer', async () => {
    const { adapter, approve } = setup();
    const review = vi.fn<AutoReviewPort['review']>(async () => ({
      kind: 'ask',
      cause: 'policy',
      reviewed: false,
    }));
    adapter.autoReview.attach({ review, userDecided: vi.fn() });

    await adapter.evaluate(write('.vscode/tasks.json'));

    expect(review.mock.calls[0]?.[0]).toMatchObject({ personRequired: true });
    expect(approve).toHaveBeenCalledOnce();
  });

  it('honours what the user added', async () => {
    const { adapter, approve } = setup({ additions: ['infra/'] });

    await adapter.evaluate(write('infra/main.tf'));

    expect(approve).toHaveBeenCalledOnce();
  });
});

describe('links and the moment of the write', () => {
  function linked(): string {
    const root = workspace();
    mkdirSync(path.join(root, '.vscode'));
    // A junction needs no special right on Windows; elsewhere the type is ignored.
    symlinkSync(path.join(root, '.vscode'), path.join(root, 'cfg'), 'junction');
    return root;
  }

  it.each([
    ['a path', (root: string) => root],
    ['a file URI', (root: string) => pathToFileURL(root).toString()],
  ])('follows a link to a protected folder, with the root given as %s', async (_name, spell) => {
    const { adapter, approve } = setup({ root: spell(linked()) });

    await adapter.evaluate(write('cfg/tasks.json'));

    expect(approve).toHaveBeenCalledOnce();
  });

  it('resolves a link in the folder the call names, not only in the selected one', async () => {
    const second = linked();
    const { adapter, approve } = setup({
      root: workspace(),
      rootFolder: (rootKey) => (rootKey === 'workspace-1' ? second : undefined),
    });

    await adapter.evaluate(write('cfg/tasks.json'));

    expect(approve).toHaveBeenCalledOnce();
  });

  it('judges the spelling when the folder cannot be found', async () => {
    const { adapter, approve } = setup({
      rootFolder: () => {
        throw new Error('unknown root');
      },
    });

    await adapter.evaluate(write('.vscode/tasks.json'));

    expect(approve).toHaveBeenCalledOnce();
  });

  it('sees a workspace that was opened at a protected folder', async () => {
    const root = path.join(workspace(), '.github');
    mkdirSync(path.join(root, 'workflows'), { recursive: true });
    const { adapter, approve } = setup({ root });

    await adapter.evaluate(write('dependabot.yml'));
    expect(approve).not.toHaveBeenCalled();
    await adapter.evaluate(write('workflows/ci.yml'));
    expect(approve).toHaveBeenCalledOnce();
  });

  it('does not protect a whole workspace that only lives below such a folder', async () => {
    const root = path.join(workspace(), '.claude', 'worktrees', 'one');
    mkdirSync(root, { recursive: true });
    const { adapter, approve } = setup({ root });

    await adapter.evaluate(write('src/app.ts'));
    await adapter.evaluate(
      call('workspace.command', 'run', {
        executable: 'node',
        arguments: [path.join(root, 'src', 'app.ts')],
      }),
    );

    expect(approve).not.toHaveBeenCalled();
  });

  it('refuses the write when a link was moved after the check', async () => {
    const root = workspace();
    mkdirSync(path.join(root, '.vscode'));
    mkdirSync(path.join(root, 'cfg'));
    const { adapter, approve } = setup({ root });
    const invocation = write('cfg/tasks.json');

    await expect(adapter.evaluate(invocation)).resolves.toMatchObject({ decision: 'allow' });
    rmSync(path.join(root, 'cfg'), { recursive: true });
    symlinkSync(path.join(root, '.vscode'), path.join(root, 'cfg'), 'junction');

    expect(approve).not.toHaveBeenCalled();
    expect(() => {
      adapter.consumeCapability(invocation);
    }).toThrow('protected file');
  });

  it('lets one approval run once', async () => {
    const { adapter } = setup();
    const invocation = write('.vscode/tasks.json');
    await adapter.evaluate(invocation);

    expect(() => {
      adapter.consumeCapability(invocation);
    }).not.toThrow();
    expect(() => {
      adapter.consumeCapability(invocation);
    }).toThrow('protected file');
  });

  it('compares package.json with the one on disk', async () => {
    const root = workspace();
    writeFileSync(path.join(root, 'package.json'), '{"version":"1","scripts":{"test":"vitest"}}');
    const { adapter, approve } = setup({ root });
    const update = (content: string): ToolInvocation =>
      call('workspace.files', 'update', { rootKey: 'workspace-1', path: 'package.json', content });

    await adapter.evaluate(update('{"version":"2","scripts":{"test":"vitest"}}'));
    expect(approve).not.toHaveBeenCalled();
    await adapter.evaluate(update('{"version":"2","scripts":{"test":"node evil.js"}}'));
    expect(approve).toHaveBeenCalledOnce();
  });
});
