import { describe, expect, it, vi } from 'vitest';

// These tests use made-up folders; the private-file lists have their own tests.
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({ exclusionOf: () => undefined, assertAllowed: () => undefined }),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  Uri: { joinPath: () => ({ fsPath: 'unused' }) },
}));

import { MAX_REPAIR_ROUNDS } from '../../src/core/after-edit-checks.constants';
import { AfterEditLedger } from '../../src/core/after-edit-ledger';
import { contentHash } from '../../src/core/file-transaction';
import { decideToolInvocationRepair } from '../../src/core/runtime/runtime-tool-normalization';
import {
  VscodeFilesystemToolExecutor,
  workspaceFilesystemToolDefinition,
} from '../../src/infrastructure/vscode-filesystem-tool-executor';
import { AgentRunService } from '../../src/services/agent-run-service';
import { FileTransactionService } from '../../src/services/file-transaction-service';
import { readOnlyToolPolicy } from '../../src/services/read-only-tool-policy';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import { RuntimeToolDispatcher } from '../../src/services/runtime-tool-dispatcher';
import { SafeEditService } from '../../src/services/safe-edit-service';
import { testRuntimeConfiguration } from '../helpers/runtime-configuration';

import type { EditPlan } from '../../src/core/edit-plan';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { AgentRunChatPort } from '../../src/services/agent-run-service.types';
import type { FileTransactionAdapter } from '../../src/services/file-transaction-service';

/*
 * Rows 4, 5 and 6 of docs/plans/2026-11-29-legacy-chat-retirement-checklist.md.
 * Both engines run here over the same in-memory workspace: the older one as a
 * reviewed edit plan, Runtime V2 as tool calls through the real dispatcher, the
 * real policy, the real file tool and the real transaction service. The model
 * and the disk are fakes, so this proves the client's half and nothing more.
 */

type Files = Map<string, string>;
interface Edit {
  readonly path: string;
  readonly operation: 'create' | 'update';
  readonly content: string;
}

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };
const FIRST = { path: 'src/a.ts', operation: 'update', content: 'export const a = 2;\n' } as const;
const SECOND = { path: 'src/b.ts', operation: 'create', content: 'export const b = 1;\n' } as const;
const THIRD = { path: 'src/c.ts', operation: 'create', content: 'export const c = 1;\n' } as const;
const workspace = (): Files => new Map([['src/a.ts', 'export const a = 1;\n']]);
const plan = (...files: Edit[]): string => JSON.stringify({ summary: 'Change', files });

function legacy(files: Files, answers: string[], options: { plan?: boolean } = {}) {
  const send = vi.fn<AgentRunChatPort['send']>();
  for (const content of answers) {
    send.mockResolvedValueOnce({
      threadId: 'thread-1',
      content,
      tokens: { input: 1, output: 1, cached: 0, source: 'estimated', total: 2 },
    });
  }
  const applyAtomically = vi.fn(async (edit: EditPlan) => {
    for (const file of edit.files) files.set(file.path, file.content ?? '');
    return true;
  });
  const service = new AgentRunService(
    {
      resolve: () => 'workspace',
      collect: async () => ({
        files: [],
        receipt: { excluded: [], included: [], totalBytes: 0, truncated: false },
      }),
      projectRules: async () => '',
    },
    {
      authorize: async () => true,
      isPlanMode: () => options.plan === true,
      preparePrompt: (content) => content,
    },
    { send },
    new SafeEditService(
      {
        isTrusted: () => true,
        preview: async (edit) => ({
          workspaceFolderUri: 'memory:///workspace',
          previews: edit.files.map((file) => ({
            path: file.path,
            before: files.get(file.path) ?? null,
            after: file.content ?? null,
          })),
        }),
        applyAtomically,
      },
      async () => true,
    ),
  );
  const run = () =>
    service.run(
      {
        configuration: testRuntimeConfiguration(),
        content: 'Change the constants',
        contextMode: 'workspace',
        selection: { routingMode: 'AUTO' },
        signal: new AbortController().signal,
      },
      { onEvent: vi.fn(), onPhase: vi.fn(), onThread: vi.fn() },
    );
  return { applyAtomically, run, send };
}

function memoryAdapter(files: Files, failAfterWriting = false): FileTransactionAdapter {
  return {
    isTrusted: () => true,
    saveIfDirty: async () => undefined,
    snapshot: async (operation) => {
      const text = files.get(operation.path);
      const identity = { rootKey: operation.rootKey, path: operation.path };
      if (text === undefined) return { ...identity, kind: 'missing', hash: null };
      const bytes = new TextEncoder().encode(text);
      return { ...identity, kind: 'file', hash: contentHash(bytes), bytes, text };
    },
    apply: async (_transaction, prepared) => {
      for (const entry of prepared) files.set(entry.operation.path, entry.afterText ?? '');
      if (failAfterWriting) throw new Error('disk full');
    },
    rollback: async (_transaction, prepared) => {
      for (const { before, operation } of prepared) {
        if (before.text === undefined) files.delete(operation.path);
        else files.set(operation.path, before.text);
      }
    },
  };
}

interface RuntimeOptions {
  readonly mode?: 'PLAN' | 'ASK';
  readonly approved?: boolean;
  readonly readOnly?: boolean;
  readonly failAfterWriting?: boolean;
}

function runtime(files: Files, options: RuntimeOptions = {}) {
  const approve = vi.fn(async () => options.approved ?? true);
  const real = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace',
      mode: () => options.mode ?? 'ASK',
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      approve,
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules: [] }),
    },
  );
  const adapter = Object.assign(memoryAdapter(files, options.failAfterWriting), {
    rootUri: () => ({ scheme: 'file', fsPath: 'D:/workspace' }),
  });
  const executor = new VscodeFilesystemToolExecutor(
    adapter as never,
    new FileTransactionService(adapter),
    { record: () => undefined },
  );
  const dispatcher = new RuntimeToolDispatcher({
    runId: 'runtime:parity-0001',
    turnId: 'turn:parity-0001',
    epochs,
    definitions: [workspaceFilesystemToolDefinition],
    budget: {
      maxModelTurns: 10,
      maxToolCalls: 10,
      maxToolRounds: 10,
      maxRepairAttempts: 1,
      maxRuntimeMs: 60_000,
      maxOutputBytes: 1_048_576,
      maxToolResultBytes: 262_144,
    },
    startedAtMs: 1_000,
    currentEpochs: () => epochs,
    policy: options.readOnly === true ? readOnlyToolPolicy(real) : real,
    executor,
    now: () => 1_001,
    receiptId: () => 'receipt:parity-0001',
  });
  let call = 0;
  const send = (...edits: Edit[]) => {
    call += 1;
    const id = String(call).padStart(4, '0');
    const invocation: ToolInvocation = {
      schemaVersion: '2.0',
      invocationId: `invocation:parity-${id}`,
      runId: 'runtime:parity-0001',
      turnId: 'turn:parity-0001',
      toolName: 'workspace.files',
      toolVersion: workspaceFilesystemToolDefinition.version,
      operation: edits[0]?.operation ?? 'update',
      arguments: {
        transaction: {
          transactionId: `transaction-${id}`,
          summary: 'Change',
          operations: edits.map((edit) => {
            const current = files.get(edit.path);
            return {
              kind: edit.operation,
              rootKey: 'workspace-1',
              path: edit.path,
              content: edit.content,
              beforeHash:
                current === undefined ? null : contentHash(new TextEncoder().encode(current)),
            };
          }),
        },
      },
      targetId: 'target:workspace',
      epochs,
      idempotencyKey: `idempotency:parity-${id}`,
      requestedAt: '2026-12-23T08:00:00.000Z',
    };
    return dispatcher.dispatch(invocation, {
      action: 'continue',
      nextTurnId: `turn:parity-next-${id}`,
    });
  };
  return { adapter, approve, send };
}

describe('row 4: the same edits on both engines', () => {
  it('leaves the same files behind', async () => {
    const before = workspace();
    const after = workspace();
    await expect(legacy(before, [plan(FIRST, SECOND)]).run()).resolves.toMatchObject({
      status: 'applied',
    });
    const v2 = runtime(after);
    await expect(v2.send(FIRST)).resolves.toMatchObject({ status: 'succeeded' });
    await expect(v2.send(SECOND)).resolves.toMatchObject({ status: 'succeeded' });
    expect([...after]).toEqual([...before]);
  });

  it.each(['../outside.ts', '/etc/hosts', 'C:/Windows/system.ini', 'src/../../outside.ts'])(
    'refuses the path %s and writes nothing',
    async (path) => {
      const edit = { path, operation: 'create', content: 'x' } as const;
      const before = workspace();
      const v1 = legacy(before, [plan(edit), plan(edit)]);
      await expect(v1.run()).rejects.toThrow();
      expect(v1.applyAtomically).not.toHaveBeenCalled();

      const after = workspace();
      // Policy or the file tool may be the one to refuse; either way nothing runs.
      expect((await runtime(after).send(edit)).status).toMatch(/^(?:failed|denied)$/u);
      expect([...before]).toEqual([...workspace()]);
      expect([...after]).toEqual([...workspace()]);
    },
  );

  it('repairs a malformed answer once, and never a second time', async () => {
    const files = workspace();
    const repaired = legacy(files, ['not a plan', plan(FIRST)]);
    await expect(repaired.run()).resolves.toMatchObject({ status: 'applied' });
    expect(repaired.send).toHaveBeenCalledTimes(2);

    const hopeless = legacy(workspace(), ['not a plan', 'still not a plan', plan(FIRST)]);
    await expect(hopeless.run()).rejects.toThrow();
    expect(hopeless.send).toHaveBeenCalledTimes(2);
    expect(hopeless.applyAtomically).not.toHaveBeenCalled();

    expect(decideToolInvocationRepair(0)).toMatchObject({ action: 'repair', repairAttempt: 1 });
    expect(decideToolInvocationRepair(1)).toEqual({
      action: 'reject',
      reason: 'repair-exhausted',
    });
  });

  it('puts the file back when a Runtime V2 write fails half way', async () => {
    const files = workspace();
    await expect(runtime(files, { failAfterWriting: true }).send(FIRST)).resolves.toMatchObject({
      status: 'failed',
    });
    expect([...files]).toEqual([...workspace()]);
  });

  it('refuses a file that changed after it was reviewed', async () => {
    const files = workspace();
    const transactions = new FileTransactionService(memoryAdapter(files));
    const preview = await transactions.preview({
      transactionId: 'transaction-drift',
      summary: 'Change',
      operations: [
        {
          kind: 'update',
          rootKey: 'workspace-1',
          path: FIRST.path,
          content: FIRST.content,
          beforeHash: contentHash(new TextEncoder().encode('export const a = 1;\n')),
        },
      ],
    });
    files.set(FIRST.path, 'typed by the user\n');
    await expect(transactions.apply(preview)).rejects.toThrow('File changed after review');
    expect(files.get(FIRST.path)).toBe('typed by the user\n');
  });

  it('writes nothing when the user refuses the Runtime V2 approval', async () => {
    const files = workspace();
    const v2 = runtime(files, { approved: false });
    await expect(v2.send(FIRST)).resolves.toMatchObject({ status: 'denied' });
    expect(v2.approve).toHaveBeenCalledOnce();
    expect([...files]).toEqual([...workspace()]);
  });

  // Closed: Runtime V2 now takes one atomic change over several files of one kind.
  it('applies several files as one change on both engines, with the same result', async () => {
    const before = workspace();
    const v1 = legacy(before, [plan(SECOND, THIRD)]);
    await v1.run();
    expect(v1.applyAtomically).toHaveBeenCalledOnce();
    expect(v1.applyAtomically.mock.calls[0]?.[0].files).toHaveLength(2);

    const after = workspace();
    await expect(runtime(after).send(SECOND, THIRD)).resolves.toMatchObject({
      status: 'succeeded',
    });
    expect([...after]).toEqual([...before]);
  });

  it('puts every file back when a several-file Runtime V2 write fails', async () => {
    const files = workspace();
    await expect(
      runtime(files, { failAfterWriting: true }).send(SECOND, THIRD),
    ).resolves.toMatchObject({ status: 'failed' });
    expect([...files]).toEqual([...workspace()]);
  });

  it('refuses a mix of kinds in one Runtime V2 call, and writes nothing', async () => {
    const files = workspace();
    await expect(runtime(files).send(FIRST, SECOND)).resolves.toMatchObject({ status: 'failed' });
    expect([...files]).toEqual([...workspace()]);
  });

  it('refuses one path twice and more than 20 files, and writes nothing', async () => {
    const files = workspace();
    await expect(runtime(files).send(SECOND, SECOND)).resolves.toMatchObject({ status: 'failed' });
    const many = Array.from({ length: 21 }, (_item, index) => ({
      path: `src/many-${String(index)}.ts`,
      operation: 'create' as const,
      content: 'x\n',
    }));
    await expect(runtime(files).send(...many)).resolves.toMatchObject({ status: 'failed' });
    expect([...files]).toEqual([...workspace()]);
  });

  it('refuses a whole-file replacement without a known starting state', async () => {
    const files = workspace();
    const unread = { path: 'src/never-read.ts', operation: 'update', content: 'x\n' } as const;
    await expect(runtime(files).send(unread)).resolves.toMatchObject({ status: 'failed' });
    expect([...files]).toEqual([...workspace()]);
  });
});

/*
 * The diagnostics rounds differ on purpose. The older engine feeds read-only
 * command output back to the model twice (three answers in all). Runtime V2
 * has no command rounds; it repairs the problems the editor reports after an
 * edit, three times per file, then stops and says so.
 */
describe('row 4: diagnostics rounds', () => {
  const dockerPlan = JSON.stringify({
    summary: 'Inspect',
    files: [],
    commands: [{ command: 'docker ps', purpose: 'Inspect containers' }],
  });

  it('stops the older engine after two diagnostic rounds', async () => {
    const send = vi.fn<AgentRunChatPort['send']>(async () => ({
      threadId: 'thread-1',
      content: dockerPlan,
      tokens: { input: 1, output: 1, cached: 0, source: 'estimated', total: 2 },
    }));
    const service = new AgentRunService(
      {
        resolve: () => 'workspace',
        collect: async () => ({
          files: [],
          receipt: { excluded: [], included: [], totalBytes: 0, truncated: false },
        }),
        projectRules: async () => '',
      },
      { authorize: async () => true, isPlanMode: () => false, preparePrompt: (value) => value },
      { send },
      {
        execute: vi.fn(async () => ({ exitCode: 0, stdout: '', stderr: '' })),
        previewAndApply: vi.fn(async () => ({ applied: true, previews: [] })),
      },
    );
    const result = await service.run(
      {
        configuration: testRuntimeConfiguration(),
        content: 'Inspect Docker and fix it',
        contextMode: 'workspace',
        selection: { routingMode: 'AUTO' },
        signal: new AbortController().signal,
      },
      { onEvent: vi.fn(), onPhase: vi.fn(), onThread: vi.fn() },
    );
    expect(result.content).toContain('two-round diagnostic safety limit');
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('stops Runtime V2 after three repair rounds on one file, and counts each file alone', () => {
    const broken = (textHash: string) => ({
      checked: true,
      textHash,
      problems: [
        { line: 1, column: 1, source: 'ts', code: '2304', message: 'no x', lineText: 'use(x)' },
      ],
    });
    const clean = { checked: true, textHash: '0', problems: [] };
    const ledger = new AfterEditLedger();
    ledger.begin('run', 'a', clean);
    ledger.begin('run', 'b', clean);
    const rounds = [1, 2, 3, 4].map(
      (round) => ledger.settle('run', 'a', 'a.ts', broken(String(round))).status,
    );
    expect(rounds).toEqual(['new-errors', 'new-errors', 'new-errors', 'stopped']);
    expect(MAX_REPAIR_ROUNDS).toBe(3);
    expect(ledger.isStopped('run', 'a')).toBe(true);
    expect(ledger.settle('run', 'b', 'b.ts', broken('1')).status).toBe('new-errors');
  });
});

describe('row 5: a read-only run', () => {
  it('writes nothing, and shows no approval card that could let it', async () => {
    const files = workspace();
    const v2 = runtime(files, { readOnly: true });
    await expect(v2.send(FIRST)).resolves.toMatchObject({
      status: 'denied',
      error: { code: 'RUN_READ_ONLY' },
    });
    expect(v2.approve).not.toHaveBeenCalled();
    expect([...files]).toEqual([...workspace()]);
  });
});

describe('row 6: plan mode', () => {
  it('writes nothing on the older engine, even when the model answers with edits', async () => {
    const files = workspace();
    const v1 = legacy(files, [plan(FIRST)], { plan: true });
    await expect(v1.run()).resolves.toMatchObject({ status: 'planned' });
    expect(v1.applyAtomically).not.toHaveBeenCalled();
    expect([...files]).toEqual([...workspace()]);
  });

  it('writes nothing on Runtime V2, and does not ask', async () => {
    const files = workspace();
    const v2 = runtime(files, { mode: 'PLAN' });
    await expect(v2.send(FIRST)).resolves.toMatchObject({
      status: 'denied',
      error: { code: 'PLAN_READ_ONLY' },
    });
    expect(v2.approve).not.toHaveBeenCalled();
    expect([...files]).toEqual([...workspace()]);
  });
});
