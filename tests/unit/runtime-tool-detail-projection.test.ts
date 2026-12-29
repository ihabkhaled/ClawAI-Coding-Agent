import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message }, workspace: {} }));

import { RuntimeStudioRuns } from '../../src/services/runtime-studio-runs';
import { RuntimeUiProjector } from '../../src/services/runtime-ui-projection';

import type { ToolInvocation, ToolResult } from '../../src/core/runtime/runtime-tool-contracts';
import type { OutputLogger } from '../../src/infrastructure/output-logger';
import type { FileTransactionPreview } from '../../src/services/file-transaction-service';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';
import type { ChatViewProvider } from '../../src/webview/chat-view-provider';

function harness() {
  const postEvent = vi.fn().mockResolvedValue(undefined);
  const projector = new RuntimeUiProjector(
    () => ({ postEvent }) as unknown as ChatViewProvider,
    { info: vi.fn() } as unknown as OutputLogger,
    'r1',
  );
  const request = (callId: string, toolName: string, operation: string, args: object): void => {
    projector.project({
      type: 'tool.requested',
      payload: { invocationId: callId, invocation: { toolName, operation, arguments: args } },
    } as never);
  };
  const details = (): Record<string, unknown>[] =>
    postEvent.mock.calls
      .map(([message]) => message as Record<string, unknown>)
      .filter((message) => message.type === 'TOOL_DETAIL');
  return { projector, request, details };
}

const call = (invocationId: string) => ({ invocationId }) as ToolInvocation;
const result = (structured: object) => ({ structured }) as unknown as ToolResult;
const preview = (transactionId: string, path: string) =>
  ({
    transaction: { transactionId },
    prepared: [
      {
        operation: { kind: 'update', path },
        before: { kind: 'file', text: 'a\n' },
        afterText: 'b\n',
      },
    ],
  }) as unknown as FileTransactionPreview;

describe('row details from the projector', () => {
  it('posts a command output for its own row only', () => {
    const { projector, request, details } = harness();
    request('c1', 'workspace.command', 'run', { executable: 'npm' });
    request('c2', 'workspace.files', 'read', { path: 'a.ts' });

    projector.toolDetail(call('c1'), result({ stdout: 'ok' }));
    projector.toolDetail(call('c2'), result({ stdout: 'file text' }));
    projector.toolDetail(call('unknown'), result({ stdout: 'x' }));

    expect(details()).toEqual([
      { type: 'TOOL_DETAIL', callId: 'c1', output: 'ok', truncated: false },
    ]);
  });

  it('posts a diff to the call that named the change and its path', () => {
    const { projector, request, details } = harness();
    request('c1', 'workspace.files', 'update', {
      transaction: { transactionId: 'tx-000001', operations: [{ path: 'a.ts' }] },
    });

    projector.toolDiff(preview('tx-000001', 'a.ts'));
    projector.toolDiff(preview('tx-000002', 'a.ts'));
    projector.toolDiff(preview('tx-000001', 'other.ts'));

    expect(details()).toHaveLength(1);
    expect(details()[0]).toMatchObject({
      callId: 'c1',
      change: expect.any(String),
      added: 1,
      removed: 1,
    });
  });

  it('stops listening when the run ends, also by failing', async () => {
    const dispose = vi.fn();
    const transactions = { onDidApply: { subscribe: vi.fn(() => ({ dispose })) } };
    const input = { onToolDiff: vi.fn() } as unknown as RuntimeStudioInput;
    const runs = new RuntimeStudioRuns();
    runs.edits = transactions.onDidApply as never;

    await expect(runs.during(input, () => Promise.reject(new Error('no')))).rejects.toThrow('no');

    expect(dispose).toHaveBeenCalledOnce();
  });
});
