import { afterEach, describe, expect, it, vi } from 'vitest';

import { GitToolExecutor, gitToolDefinition } from '../../src/infrastructure/git-tool-executor';
import { KnowledgeToolExecutor } from '../../src/infrastructure/knowledge-tool-executor';
import { createKnowledgeTool } from '../../src/sdk/knowledge-tool';
import { workspacePrivateGuard } from '../../src/sdk/private-files-workspace';
import { panelKnowledgePreamble } from '../../src/services/runtime-studio-knowledge';

import { cleanFixtures, fixture, ROOT_CLAUDE } from './knowledge-fixture';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { GitToolPort } from '../../src/infrastructure/git-tool-executor.types';

afterEach(cleanFixtures);

const FILES = {
  'docs/guide.md': '# Guide\n\nhow to deploy\n',
  'docs/vault/plan.md': '# Plan\n\nthe code is swordfish\n',
};

describe('the knowledge tool and clawAI.exclude', () => {
  it('leaves a private file out of the index, search and read', () => {
    const root = fixture(FILES);
    const tool = createKnowledgeTool(root, undefined, { exclude: ['docs/vault/**'] });
    const index = tool.execute('index', {});
    expect(index).toContain('1 knowledge files');
    expect(tool.execute('search', { query: 'swordfish' })).not.toContain('docs/vault/plan.md');
    expect(tool.execute('search', { query: 'deploy' })).toContain('docs/guide.md');
    expect(() => tool.execute('read', { path: 'docs/vault/plan.md' })).toThrow(/excluded/u);
  });

  it('shows it again when nothing is set', () => {
    const root = fixture(FILES);
    const tool = createKnowledgeTool(root);
    expect(tool.execute('index', {})).toContain('2 knowledge files');
    expect(tool.execute('search', { query: 'swordfish' })).toContain('docs/vault/plan.md');
  });
});

function invocation(operation: string, args: Record<string, unknown> = {}): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation-0001',
    toolName: gitToolDefinition.name,
    toolVersion: gitToolDefinition.version,
    operation,
    targetId: 'target:workspace',
    rootKey: 'workspace-root',
    arguments: args,
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
  } as unknown as ToolInvocation;
}

describe('the editor git tool and private files', () => {
  const patch = [
    'diff --git a/src/a.ts b/src/a.ts',
    '+fine',
    'diff --git a/docs/vault/plan.md b/docs/vault/plan.md',
    '+swordfish',
    '',
  ].join('\n');
  const guard = () => workspacePrivateGuard(fixture(FILES), ['docs/vault/**']);
  const port = (): GitToolPort =>
    ({
      execute: vi.fn(async () => Promise.resolve({ operation: 'diff', output: patch })),
    }) as unknown as GitToolPort;

  it('cuts the patch of a private file and keeps the rest', async () => {
    const made = guard();
    const result = await new GitToolExecutor(port(), () => made).execute(invocation('diff'));
    const output = (result.structured as { receipt: { output: string } }).receipt.output;
    expect(output).toContain('+fine');
    expect(output).not.toContain('swordfish');
  });

  it('refuses a diff that names a private path', async () => {
    const made = guard();
    await expect(
      new GitToolExecutor(port(), () => made).execute(
        invocation('diff', { path: 'docs/vault/plan.md' }),
      ),
    ).rejects.toThrow(/excluded/u);
  });

  it('is unchanged without a guard', async () => {
    const result = await new GitToolExecutor(port()).execute(invocation('diff'));
    expect((result.structured as { receipt: { output: string } }).receipt.output).toBe(patch);
  });
});

describe('the editor panel knowledge and clawAI.exclude', () => {
  const guardOf = (root: string) => workspacePrivateGuard(root, ['CLAUDE.md', 'docs/vault/**']);

  it('leaves a private instruction file out of the preamble', () => {
    const root = fixture({ ...FILES, 'CLAUDE.md': ROOT_CLAUDE });
    expect(panelKnowledgePreamble(root)).toContain('Acme');
    expect(panelKnowledgePreamble(root, guardOf)).toBe('');
  });

  it('hides private files from the editor knowledge tool', async () => {
    const root = fixture(FILES);
    const call = async (operation: string, args: Record<string, unknown>, guarded: boolean) =>
      new KnowledgeToolExecutor(() => root, guarded ? guardOf : undefined).execute({
        toolName: 'knowledge.context',
        operation,
        arguments: args,
      } as unknown as ToolInvocation);
    expect(JSON.stringify(await call('index', {}, false))).toContain('2 knowledge files');
    expect(JSON.stringify(await call('index', {}, true))).toContain('1 knowledge files');
    await expect(call('read', { path: 'docs/vault/plan.md' }, true)).rejects.toThrow(/excluded/u);
  });
});
