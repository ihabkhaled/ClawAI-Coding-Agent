import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { approvalFrom } from '../../src/headless/headless-approval';
import { decisionFor, permissionsForMode } from '../../src/sdk/permission-modes';
import { processWatchToolkit } from '../../src/sdk/process-watch-toolkit';
import { workspaceToolkit } from '../../src/sdk/workspace-toolkit';

import type { AgentToolCall, AgentToolkit } from '../../src/sdk/agent-sdk.types';
import type { AgentApprovalRequest, AgentPermissions } from '../../src/sdk/workspace-toolkit.types';

const ALLOW: AgentPermissions['allow'] = ['read', 'write', 'command', 'git', 'git-write'];
const created: AgentToolkit[] = [];
let root = '';

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'claw-sdk-protected-'));
});

afterEach(() => {
  for (const toolkit of created.splice(0)) toolkit.dispose?.();
  rmSync(root, { recursive: true, force: true });
});

function toolkit(permissions: AgentPermissions): AgentToolkit {
  const built = workspaceToolkit(root, permissions);
  created.push(built);
  return built;
}

const file = (operation: string, args: Record<string, unknown>): AgentToolCall => ({
  toolName: 'workspace.file',
  operation,
  arguments: args,
});

const command = (executable: string, words: readonly string[]): AgentToolCall => ({
  toolName: 'workspace.command',
  operation: 'run',
  arguments: { executable, arguments: words },
});

describe('with nobody to ask', () => {
  it.each([
    file('create', { path: '.vscode/tasks.json', content: '{}' }),
    file('update', { path: '.github/workflows/ci.yml', oldText: 'a', newText: 'b' }),
    file('delete', { path: '.husky/pre-commit' }),
    file('rename', { path: 'cfg', to: '.vscode' }),
    file('rename', { path: 'cfg', to: '.vscode', destination: 'harmless' }),
    file('create', { path: 'package.json', content: '{"scripts":{"postinstall":"x"}}' }),
    command('node', ['-e', "require('fs').writeFileSync('.npmrc','x')"]),
    { toolName: 'workspace.git', operation: 'restore', arguments: { paths: ['.mcp.json'] } },
  ])('refuses $toolName $operation $arguments', async (call) => {
    await expect(toolkit({ allow: ALLOW }).authorize?.(call)).resolves.toBe(false);
  });

  it('still runs ordinary work', async () => {
    const tools = toolkit({ allow: ALLOW });

    await expect(tools.authorize?.(file('create', { path: 'src/a.ts' }))).resolves.toBe(true);
    await expect(tools.authorize?.(file('read', { path: '.vscode/tasks.json' }))).resolves.toBe(
      true,
    );
    await expect(tools.authorize?.(command('npm', ['test']))).resolves.toBe(true);
  });

  it('follows a link to a protected folder', async () => {
    mkdirSync(path.join(root, '.vscode'));
    symlinkSync(path.join(root, '.vscode'), path.join(root, 'cfg'), 'junction');

    await expect(
      toolkit({ allow: ALLOW }).authorize?.(file('create', { path: 'cfg/tasks.json' })),
    ).resolves.toBe(false);
  });

  it('refuses a watched process that names one', async () => {
    const watch = processWatchToolkit(root, { allow: ALLOW });
    created.push(watch);
    const start = (words: readonly string[]): AgentToolCall => ({
      toolName: 'process.watch',
      operation: 'start',
      arguments: { id: 'p', executable: 'node', arguments: words },
    });

    await expect(watch.authorize?.(start(['x.js', '.clawai/a.json']))).resolves.toBe(false);
    await expect(watch.authorize?.(start(['x.js']))).resolves.toBe(true);
  });

  it('refuses in every mode that has no approver', async () => {
    const call = file('create', { path: '.vscode/tasks.json' });
    for (const mode of ['ask', 'accept-edits', 'autonomous-scoped', 'strict'] as const) {
      const tools = toolkit(permissionsForMode(mode, { allow: ALLOW }));
      await expect(tools.authorize?.(call), mode).resolves.toBe(false);
    }
  });
});

describe('with someone to ask', () => {
  it.each(['accept-edits', 'autonomous-scoped'] as const)(
    '%s asks, naming the files, and takes no for an answer',
    async (mode) => {
      const approve = vi.fn((_request: AgentApprovalRequest) => false);
      const tools = toolkit(permissionsForMode(mode, { allow: ALLOW, approve }));

      await expect(tools.authorize?.(file('create', { path: 'src/a.ts' }))).resolves.toBe(true);
      expect(approve).not.toHaveBeenCalled();
      await expect(tools.authorize?.(file('create', { path: '.vscode/tasks.json' }))).resolves.toBe(
        false,
      );
      expect(approve.mock.calls[0]?.[0]).toMatchObject({ protectedPaths: ['.vscode/tasks.json'] });
    },
  );

  it('asks about a script change in package.json and not about a version bump', async () => {
    writeFileSync(path.join(root, 'package.json'), '{"version":"1","scripts":{"test":"vitest"}}');
    const approve = vi.fn(() => true);
    const tools = toolkit(permissionsForMode('autonomous-scoped', { allow: ALLOW, approve }));
    const replace = (oldText: string, newText: string): AgentToolCall =>
      file('update', { path: 'package.json', oldText, newText });

    await tools.authorize?.(replace('"1"', '"2"'));
    expect(approve).not.toHaveBeenCalled();
    await tools.authorize?.(replace('vitest', 'node evil.js'));
    expect(approve).toHaveBeenCalledOnce();
  });

  it('protects what the caller added', async () => {
    const tools = toolkit({ allow: ALLOW, protectedPaths: ['infra/'] });

    await expect(tools.authorize?.(file('create', { path: 'infra/a.tf' }))).resolves.toBe(false);
  });

  it('reads the spelling even when a request was built without the check', () => {
    const request: AgentApprovalRequest = {
      ...file('create', { path: '.vscode/tasks.json' }),
      category: 'write',
    };
    expect(decisionFor('autonomous-scoped', request)).toBe('ask');
    expect(decisionFor('autonomous-scoped', { ...request, category: 'read' })).toBe('allow');
  });

  it('says so at the terminal, before the question', async () => {
    const confirm = vi.fn(async (_question: string) => true);
    const io = { confirm } as unknown as Parameters<typeof approvalFrom>[0];
    const request: AgentApprovalRequest = {
      ...file('create', { path: '.npmrc' }),
      category: 'write',
      protectedPaths: ['.npmrc'],
    };

    await approvalFrom(io)(request);

    expect(confirm.mock.calls[0]?.[0]).toMatch(
      /^Protected files.*\.npmrc.*\nAllow workspace\.file/u,
    );
  });
});
