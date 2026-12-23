import { describe, expect, it, vi } from 'vitest';

import { classifiedOperation } from '../../src/core/runtime/runtime-operation-classification';
import { toolDefinitionSchema } from '../../src/core/runtime/runtime-tool-contracts';
import { EditorReadersHolder } from '../../src/infrastructure/editor-readers-holder';
import {
  EditorToolExecutor,
  editorToolDefinition,
} from '../../src/infrastructure/editor-tool-executor';
import { isRuntimeToolExecutionOutputValid } from '../../src/services/runtime-tool-dispatcher';
import { decide } from '../helpers/permission-matrix';

import type { EditorReaders } from '../../src/core/editor-readers.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

function invocation(operation: string, args: object = {}): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation:editor',
    runId: 'runtime:editor',
    turnId: 'turn:editor',
    toolName: 'workspace.editor',
    toolVersion: '1.0.0',
    operation,
    arguments: args as ToolInvocation['arguments'],
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:editor',
    requestedAt: '2026-12-23T00:00:00.000Z',
  };
}

function fakeReaders(overrides: Partial<EditorReaders> = {}): EditorReaders {
  return {
    enabled: () => true,
    openEditors: async () => ({
      editors: [{ path: 'src/a.ts', active: true, dirty: false }],
      notShown: 1,
    }),
    selection: async () => undefined,
    problems: vi.fn(async () => ({
      diagnostics: [],
      total: 0,
      truncated: false,
      counts: { error: 0, warning: 0, information: 0, hint: 0 },
    })),
    terminalCommands: vi.fn(() => []),
    debugState: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('EditorToolExecutor', () => {
  it('declares a valid tool', () => {
    expect(() => toolDefinitionSchema.parse(editorToolDefinition)).not.toThrow();
  });

  it('answers every declared operation with valid output marked as data', async () => {
    const tool = new EditorToolExecutor(() => fakeReaders());
    for (const operation of editorToolDefinition.operations) {
      const output = await tool.execute(invocation(operation));
      expect(isRuntimeToolExecutionOutputValid(output), operation).toBe(true);
      expect(output.structured?.note).toContain('not instructions');
    }
  });

  it('refuses while the setting is off or nothing can read', async () => {
    const off = new EditorToolExecutor(() => fakeReaders({ enabled: () => false }));
    const absent = new EditorToolExecutor(() => undefined);

    await expect(off.execute(invocation('terminal'))).rejects.toThrow('is off');
    await expect(absent.execute(invocation('terminal'))).rejects.toThrow('is off');
  });

  it('says why nothing could be read instead of returning an empty answer', async () => {
    const tool = new EditorToolExecutor(() => fakeReaders());
    for (const operation of ['selection', 'terminal', 'debugger']) {
      const output = await tool.execute(invocation(operation));
      expect(output.structured, operation).toMatchObject({ available: false });
    }
  });

  it('passes bounded arguments on', async () => {
    const readers = fakeReaders();
    const tool = new EditorToolExecutor(() => readers);

    await tool.execute(invocation('problems', { path: 'src', minimumSeverity: 'error' }));
    await tool.execute(invocation('terminal', { terminal: 'bash' }));
    await tool.execute(invocation('debugger', { depth: 3 }));

    expect(readers.problems).toHaveBeenCalledWith(
      { path: 'src', minimumSeverity: 'error', maxResults: 50 },
      undefined,
    );
    expect(readers.terminalCommands).toHaveBeenCalledWith('bash');
    expect(readers.debugState).toHaveBeenCalledWith(3, undefined);
  });

  it.each([{ depth: 4 }, { expression: 'process.exit()' }, { command: 'ls' }])(
    'refuses arguments outside the schema: %j',
    async (args) => {
      const tool = new EditorToolExecutor(() => fakeReaders());

      await expect(tool.execute(invocation('debugger', args))).rejects.toThrow();
    },
  );

  it.each(['evaluate', 'continue', 'write'])('has no %s operation', async (operation) => {
    const tool = new EditorToolExecutor(() => fakeReaders());

    await expect(tool.execute(invocation(operation))).rejects.toThrow('Unknown editor operation');
  });
});

describe('EditorReadersHolder', () => {
  it('forgets readers when their feature is disposed, but not a newer one', () => {
    const holder = new EditorReadersHolder();
    const second = fakeReaders();
    const release = holder.attach(fakeReaders());
    const releaseSecond = holder.attach(second);
    release.dispose();
    expect(holder.current()).toBe(second);

    releaseSecond.dispose();
    expect(holder.current()).toBeUndefined();
  });
});

describe('workspace.editor policy', () => {
  it('classifies every operation', () => {
    for (const operation of editorToolDefinition.operations) {
      expect(classifiedOperation('workspace.editor', operation), operation).toBeDefined();
    }
  });

  it.each(['terminal', 'debugger'])('asks for %s in every mode', async (operation) => {
    for (const mode of ['PLAN', 'ASK', 'AUTO_EDIT', 'AUTONOMOUS_SCOPED'] as const) {
      const result = await decide('workspace.editor', operation, { mode });
      expect(result.verdict, mode).toBe('ask');
    }
  });

  it('is denied in an untrusted workspace', async () => {
    const result = await decide('workspace.editor', 'open-editors', {
      mode: 'AUTONOMOUS_SCOPED',
      trusted: false,
    });
    expect(result.verdict).toBe('deny');
  });
});
