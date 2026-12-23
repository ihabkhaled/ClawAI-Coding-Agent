import { describe, expect, it, vi } from 'vitest';

import { DiagramToolExecutor } from '../../src/infrastructure/diagram-tool-executor';
import { FileTransactionService } from '../../src/services/file-transaction-service';

import type {
  RuntimeJsonObject,
  ToolInvocation,
} from '../../src/core/runtime/runtime-tool-contracts';

const diagram = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] };

function invocation(operation: string, args: RuntimeJsonObject): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:diagram-test',
    runId: 'runtime:diagram-test',
    turnId: 'turn:diagram-test',
    toolName: 'workspace.diagram',
    toolVersion: '1.0.0',
    operation,
    arguments: args,
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:diagram-test',
    requestedAt: '2026-12-23T12:00:00.000Z',
  };
}

function setup(kind: 'file' | 'missing' = 'missing', trusted = true) {
  const apply = vi.fn(async () => undefined);
  const files = new FileTransactionService({
    isTrusted: () => trusted,
    saveIfDirty: async () => undefined,
    snapshot: async ({ rootKey, path }) => ({
      rootKey,
      path,
      kind,
      hash: kind === 'file' ? 'a'.repeat(64) : null,
    }),
    apply,
    rollback: async () => undefined,
  });
  return { apply, executor: new DiagramToolExecutor(files) };
}

describe('DiagramToolExecutor', () => {
  it('creates one new file whose format comes from its name', async () => {
    const { apply, executor } = setup();

    const output = await executor.execute(
      invocation('create', { path: 'docs/flow.drawio', diagram }),
    );

    expect(output.structured).toMatchObject({ format: 'drawio', nodes: 2, edges: 1, groups: 0 });
    expect(apply).toHaveBeenCalledOnce();
    expect(apply).toHaveBeenCalledWith(
      expect.objectContaining({
        operations: [
          expect.objectContaining({
            kind: 'create',
            path: 'docs/flow.drawio',
            content: expect.stringContaining('<mxfile>') as string,
          }),
        ],
      }),
      expect.anything(),
      expect.any(AbortSignal),
    );
  });

  it('lists formats and renders text without touching a file', async () => {
    const { apply, executor } = setup();

    const formats = await executor.execute(invocation('formats', {}));
    const rendered = await executor.execute(
      invocation('render', { format: 'd2', mermaid: 'flowchart TD\n  a --> b' }),
    );

    expect(JSON.stringify(formats.structured)).toContain('excalidraw');
    expect(rendered.structured).toMatchObject({ format: 'd2', nodes: 2 });
    expect(apply).not.toHaveBeenCalled();
  });

  it.each([
    ['an existing file', 'file', { path: 'a.svg', diagram }],
    ['a path outside', 'missing', { path: '../a.svg', diagram }],
    ['another file type', 'missing', { path: 'a.ts', diagram }],
    ['a format that is not the name’s', 'missing', { path: 'a.svg', format: 'd2', diagram }],
    ['two sources', 'missing', { path: 'a.svg', diagram, mermaid: 'flowchart TD\n  a --> b' }],
    ['no source', 'missing', { path: 'a.svg' }],
    ['a bad graph', 'missing', { path: 'a.svg', diagram: { nodes: [] } }],
  ] as const)('writes nothing for %s', async (_name, kind, args) => {
    const { apply, executor } = setup(kind);
    const run = executor.execute(
      invocation('create', JSON.parse(JSON.stringify(args)) as RuntimeJsonObject),
    );
    await expect(run).rejects.toThrow();
    expect(apply).not.toHaveBeenCalled();
  });

  it('writes nothing in an untrusted workspace or after a stop', async () => {
    const untrusted = setup('missing', false);
    const call = invocation('create', { path: 'a.svg', diagram });
    await expect(untrusted.executor.execute(call)).rejects.toThrow();
    const stopped = setup();
    await expect(stopped.executor.execute(call, AbortSignal.abort())).rejects.toThrow();
    expect(untrusted.apply).not.toHaveBeenCalled();
    expect(stopped.apply).not.toHaveBeenCalled();
  });

  it('asks for create when the text is too long to hand back', async () => {
    const label = 'long words here '.repeat(18);
    const nodes = Array.from({ length: 150 }, (_value, index) => ({ id: String(index), label }));
    await expect(
      setup().executor.execute(invocation('render', { format: 'excalidraw', diagram: { nodes } })),
    ).rejects.toThrow('Use create');
  });
});
