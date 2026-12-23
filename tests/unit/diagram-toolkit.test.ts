import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { agentToolkit } from '../../src/sdk/agent-toolkit';
import { diagramToolkit } from '../../src/sdk/diagram-toolkit';

import type { AgentToolCall } from '../../src/sdk/agent-sdk.types';

const diagram = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] };
let root = '';

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'clawai-diagram-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function call(operation: string, args: Record<string, unknown> = {}): AgentToolCall {
  return { toolName: 'workspace.diagram', operation, arguments: args };
}

async function run(toolkit: ReturnType<typeof diagramToolkit>, request: AgentToolCall) {
  return toolkit.execute(request);
}

function operations(toolkit: ReturnType<typeof diagramToolkit>): unknown {
  return (toolkit.definitions[0] as { operations: string[] } | undefined)?.operations;
}

describe('diagramToolkit', () => {
  it('writes one new file and never over an existing one', async () => {
    const toolkit = diagramToolkit(root, { allow: ['read', 'write'] });
    const create = call('create', { path: 'flow.svg', diagram });

    await run(toolkit, create);
    const first = readFileSync(path.join(root, 'flow.svg'), 'utf8');
    expect(first).toContain('<svg ');

    writeFileSync(path.join(root, 'flow.svg'), 'mine');
    await expect(run(toolkit, create)).rejects.toThrow('already exists');
    expect(readFileSync(path.join(root, 'flow.svg'), 'utf8')).toBe('mine');
  });

  it('offers and allows only what the run was granted', async () => {
    expect(operations(diagramToolkit(root, { allow: [] }))).toBeUndefined();
    const reader = diagramToolkit(root, { allow: ['read'] });
    expect(operations(reader)).toEqual(['formats', 'render']);
    await expect(reader.authorize?.(call('render'))).resolves.toBe(true);
    await expect(reader.authorize?.(call('create', { path: 'a.svg' }))).resolves.toBe(false);
    await expect(reader.authorize?.(call('constructor'))).resolves.toBe(false);
  });

  it('asks before a write and names a protected file', async () => {
    const approve = vi.fn(async () => false);
    const toolkit = diagramToolkit(root, { allow: ['write'], approve });
    await expect(
      toolkit.authorize?.(call('create', { path: '.vscode/a.svg', diagram })),
    ).resolves.toBe(false);
    expect(approve).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'write', protectedPaths: ['.vscode/a.svg'] }),
    );
  });

  it('refuses a protected file when there is nobody to ask', async () => {
    const toolkit = diagramToolkit(root, { allow: ['write'] });
    await expect(
      toolkit.authorize?.(call('create', { path: '.vscode/a.svg', diagram })),
    ).resolves.toBe(false);
    await expect(toolkit.authorize?.(call('create', { path: 'a.svg', diagram }))).resolves.toBe(
      true,
    );
  });

  it.each(['../a.svg', '/a.svg', 'C:\\a.svg', '.git/a.svg', '.env.svg', 'docs/a.svg'])(
    'stays inside the workspace and the write scope: %s',
    async (target) => {
      const toolkit = diagramToolkit(root, { allow: ['write'], writeDeny: ['docs/**'] });
      await expect(run(toolkit, call('create', { path: target, diagram }))).rejects.toThrow();
      expect(existsSync(path.join(root, 'docs'))).toBe(false);
      expect(existsSync(path.resolve(root, '..', 'a.svg'))).toBe(false);
    },
  );
});

describe('switching it on', () => {
  const names = (diagrams: boolean) =>
    agentToolkit({
      auth: { token: 'unused' },
      workspaceRoot: root,
      permissions: { allow: ['read', 'write'] },
      ...(diagrams ? { diagrams: true } : {}),
    }).definitions.map((entry) => (entry as { name: string }).name);

  it('is off until the caller asks for it', () => {
    expect(names(false)).not.toContain('workspace.diagram');
    expect(names(true)).toContain('workspace.diagram');
  });

  it('is one flag on the command line', () => {
    const parse = (...extra: string[]) =>
      parseHeadlessArgs(['-p', 'task', ...extra], {}, process.cwd());
    expect(parse('--diagrams')).toMatchObject({ kind: 'run', invocation: { diagrams: true } });
    expect(parse()).not.toMatchObject({ invocation: { diagrams: true } });
  });
});
