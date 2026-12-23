import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

vi.mock('node:fs/promises', () => ({ realpath: vi.fn(async (value: string) => value) }));

vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({ exclusionOf: () => undefined, assertAllowed: () => undefined }),
}));

vi.mock('vscode', () => {
  const uri = (fsPath: string) => ({
    fsPath,
    path: fsPath.replaceAll('\\', '/'),
    scheme: 'file',
    toString: () => `file:///${fsPath.replaceAll('\\', '/')}`,
  });
  return {
    CancellationTokenSource: class CancellationTokenSource {
      readonly token = {};
      cancel = (): void => undefined;
      dispose = (): void => undefined;
    },
    FileType: { File: 1, Directory: 2 },
    RelativePattern: class RelativePattern {
      constructor(
        readonly base: { fsPath: string },
        readonly pattern: string,
      ) {}
    },
    Uri: {
      file: uri,
      joinPath: (base: { fsPath: string }, ...parts: string[]) =>
        uri([base.fsPath, ...parts].join('\\')),
    },
    workspace: {
      asRelativePath: (value: { path: string }) => value.path.replace('C:/workspace/', ''),
      findFiles: vi.fn(),
      fs: { stat: vi.fn(async () => ({ type: 2 })), readFile: vi.fn() },
      textDocuments: [],
      workspaceFolders: [],
    },
  };
});

import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import {
  VscodeFilesystemToolExecutor,
  workspaceFilesystemToolDefinition,
} from '../../src/infrastructure/vscode-filesystem-tool-executor';
import { FileTransactionService } from '../../src/services/file-transaction-service';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import { RuntimeRunService } from '../../src/services/runtime-run-service';
import { resumeEpochs } from '../helpers/runtime-resume-harness';

import type { ToolResult } from '../../src/core/runtime/runtime-tool-contracts';

const HASH = `sha256:${'1'.repeat(64)}`;
const THREAD = 'thread:follow-up-chain';
/** The live backend gave up on a silent client after nine minutes. */
const BACKEND_PATIENCE_MS = 540_000;

/** What goes wrong on the computer or the line during one follow-up. */
type Trouble =
  'none' | 'slow-files' | 'listing-never-answers' | 'file-never-reads' | 'line-cut' | 'bad-call';

const TROUBLES: readonly Trouble[] = [
  'none',
  'slow-files',
  'listing-never-answers',
  'file-never-reads',
  'line-cut',
  'bad-call',
];

function setDisk(trouble: Trouble): void {
  const never = new Promise<never>(() => undefined);
  const found = Array.from({ length: trouble === 'slow-files' ? 5_000 : 40 }, (_entry, index) =>
    vscode.Uri.file(`C:\\workspace\\src\\file-${String(index)}.ts`),
  );
  vi.mocked(vscode.workspace.findFiles)
    .mockReset()
    .mockReturnValue(trouble === 'listing-never-answers' ? never : Promise.resolve(found));
  vi.mocked(vscode.workspace.fs.readFile)
    .mockReset()
    .mockImplementation(() =>
      trouble === 'file-never-reads'
        ? never
        : new Promise((resolve) => {
            setTimeout(() => {
              resolve(new TextEncoder().encode('class OnboardingController {}'));
            }, 120);
          }),
    );
}

/** A backend for one conversation: each run asks for one search, waits for its result, then answers. */
function backendFor(troubleOf: (run: number) => Trouble) {
  let run = 0;
  const results: ToolResult[] = [];
  let resultArrived: () => void = () => undefined;
  let waiting = Promise.resolve();
  let opened = 0;
  const frame = (type: string, sequence: number, payload: Record<string, unknown>): Uint8Array =>
    new TextEncoder().encode(
      `data: ${JSON.stringify({
        schemaVersion: '2.0',
        eventId: `evt:chain-${String(run)}-${String(sequence)}`,
        runId: `runtime:chain-${String(run)}`,
        sequence,
        timestamp: new Date().toISOString(),
        type,
        visibility: 'user',
        sensitivity: 'sensitive-redacted',
        epochs: resumeEpochs,
        payload,
      })}\n\n`,
    );
  const invocation = () => ({
    schemaVersion: '2.0',
    invocationId: `invocation:chain-${String(run)}`,
    runId: `runtime:chain-${String(run)}`,
    turnId: `turn:chain-${String(run)}`,
    toolName: 'workspace.files',
    toolVersion: '2.0.0',
    operation: 'search',
    arguments:
      troubleOf(run) === 'bad-call'
        ? { rootKey: 'workspace-1', query: 'Onboarding', nonsense: true }
        : { rootKey: 'workspace-1', query: 'Onboarding' },
    targetId: 'target:workspace',
    epochs: resumeEpochs,
    idempotencyKey: `invocation-key:chain-${String(run)}`,
    requestedAt: new Date().toISOString(),
  });
  const client = {
    cancelRuntime: vi.fn(async () => undefined),
    steerRuntime: vi.fn(),
    startRuntime: vi.fn(async () => {
      run += 1;
      opened = 0;
      waiting = new Promise<void>((resolve) => {
        resultArrived = resolve;
      });
      return { runId: `runtime:chain-${String(run)}`, generation: 'generation-0001' };
    }),
    submitRuntimeResult: vi.fn(async (_binding: unknown, _key: string, result: ToolResult) => {
      results.push(result);
      resultArrived();
    }),
    openRuntimeStream: vi.fn(async (_binding: unknown, after: number) => {
      opened += 1;
      const cut = troubleOf(run) === 'line-cut' && opened === 1;
      return new Response(
        new ReadableStream<Uint8Array>({
          async start(controller) {
            if (after < 0) {
              const requested = invocation();
              controller.enqueue(
                frame('tool.requested', 0, {
                  invocation: requested,
                  invocationId: requested.invocationId,
                }),
              );
            }
            if (cut) {
              // After the frame above was read: an error drops what is still queued.
              setTimeout(() => {
                controller.error(new Error('socket hang up'));
              }, 5);
              return;
            }
            await waiting;
            controller.enqueue(frame('run.completed', 1, {}));
            controller.close();
          },
        }),
      );
    }),
  };
  return { client, results };
}

describe('many follow-ups in one conversation', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Live, 2026-12-23: the second prompt of a conversation sat on "searching the workspace" until the
  // run died, and so did the third and the fourth.
  it('answers every one of thirty, whatever goes wrong underneath', async () => {
    const troubleOf = (run: number): Trouble => TROUBLES[(run - 1) % TROUBLES.length] ?? 'none';
    const backend = backendFor(troubleOf);
    const transport = new BackendRuntimeTransport(() => backend.client as never, {
      delete: async () => undefined,
      load: async () => undefined,
      save: async () => undefined,
    });
    const adapter = new VscodeFileTransactionAdapter();
    adapter.registerRuntimeRoot('workspace-1', 'C:\\workspace');
    const files = new VscodeFilesystemToolExecutor(adapter, new FileTransactionService(adapter), {
      record: () => undefined,
    });
    const ended: string[] = [];
    let receipts = 0;
    const service = new RuntimeRunService({
      clock: { now: () => Date.now() },
      currentEpochs: () => resumeEpochs,
      eventSink: { publishBatch: () => undefined },
      executor: { execute: (call, signal) => files.execute(call, signal) },
      policy: {
        evaluate: async () => ({ code: 'ALLOW', decision: 'allow', message: 'Allowed.' }),
      },
      receiptId: () => `receipt:chain-${String((receipts += 1))}`,
      transport,
    });
    const stream = new RuntimeEventStreamService(transport);

    for (let prompt = 1; prompt <= 30; prompt += 1) {
      setDisk(troubleOf(prompt));
      const startedAt = Date.now();
      const { runId } = await service.start({
        budget: {
          maxModelTurns: 10,
          maxToolCalls: 20,
          maxToolRounds: 20,
          maxRepairAttempts: 1,
          maxRuntimeMs: 900_000,
          maxOutputBytes: 1_048_576,
          maxToolResultBytes: 262_144,
        },
        definitions: [workspaceFilesystemToolDefinition],
        epochs: resumeEpochs,
        runId: `runtime:local-${String(prompt)}`,
        turnId: `turn:first-${String(prompt)}`,
        threadId: THREAD,
        clientRequestId: `request:chain-${String(prompt)}`,
        idempotencyKey: `request:chain-${String(prompt)}`,
        prompt: `Follow-up ${String(prompt)}`,
        manifestHash: HASH,
        toolCatalogHash: HASH,
        provider: 'ANTHROPIC',
        model: 'claude-sonnet-5-5',
      });
      const progress = { done: false };
      const following = stream
        .follow(
          runId,
          service,
          {
            onEvent: (event) => {
              if (event.type === 'run.completed') ended.push(runId);
            },
          },
          new AbortController().signal,
        )
        .finally(() => {
          progress.done = true;
        });
      while (!progress.done && Date.now() - startedAt < BACKEND_PATIENCE_MS) {
        await vi.advanceTimersByTimeAsync(250);
      }

      expect(progress.done, `follow-up ${String(prompt)} (${troubleOf(prompt)}) is stuck`).toBe(
        true,
      );
      await following;
      expect(Date.now() - startedAt).toBeLessThan(61_000);
      // The panel closes the local run when the stream ends, as the coordinator does.
      await service.cancel();
    }

    expect(ended).toHaveLength(30);
    expect(backend.results).toHaveLength(30);
    const byTrouble = (trouble: Trouble): ToolResult[] =>
      backend.results.filter((_result, index) => troubleOf(index + 1) === trouble);
    for (const trouble of ['none', 'slow-files', 'file-never-reads', 'line-cut'] as const)
      expect(byTrouble(trouble).every((result) => result.status === 'succeeded')).toBe(true);
    // Failures go back to the model as something it can act on, and the run goes on.
    for (const trouble of ['listing-never-answers', 'bad-call'] as const)
      expect(byTrouble(trouble).every((result) => result.status === 'failed')).toBe(true);
  });
});
