import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: { getConfiguration: () => ({ inspect: () => undefined }) },
}));

import { BROWSER_EVIDENCE_TAP } from '../../src/services/browser-evidence-tap.constants';
import { registerBrowserEvidence } from '../../src/services/features/browser-evidence-feature';
import { ChatExtraRouter } from '../../src/webview/chat-extras';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { FeatureHost } from '../../src/services/feature-host.types';

const EPOCHS = { account: 0, workspace: 0, target: 0, policy: 0 };
const RUN = 'run-0001';

const navigate = {
  toolName: 'workspace.browser',
  operation: 'navigate',
  runId: RUN,
  arguments: { sessionId: 'browser-1' },
} as unknown as ToolInvocation;

describe('registerBrowserEvidence', () => {
  let root = '';
  let disposables: readonly { dispose(): unknown }[] = [];

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'claw-evidence-feature-'));
  });

  afterEach(async () => {
    for (const disposable of disposables) disposable.dispose();
    await rm(root, { recursive: true, force: true });
  });

  function harness() {
    const extras = new ChatExtraRouter();
    const memento = new Map<string, unknown>([
      [
        'clawAI.runtimeBindings.v2',
        [{ threadId: 'thread-1', runId: RUN, generation: 'g-1', epochs: EPOCHS }],
      ],
    ]);
    const runtime = {
      activeRunId: RUN,
      runs: { [RUN]: { status: 'running' } } as Record<string, { status: string }>,
    };
    const snapshot = { runtime, models: [], routingMode: 'AUTO', selectedModel: '' };
    const listeners = new Set<(value: unknown) => void>();
    const postExtra = vi.fn(async (_id: string, _payload: unknown): Promise<void> => undefined);
    const admission = { threadId: 'thread-1' };
    const captureAdmission = vi.fn(() => admission);
    const runAgent = vi.fn(async (_input: unknown): Promise<void> => undefined);
    const host = {
      chatView: { extras, postExtra },
      context: {
        workspaceState: {
          get: (key: string) => memento.get(key),
          update: async (key: string, value: unknown) => {
            memento.set(key, value);
          },
        },
      },
      coordinator: { captureAdmission, runAgent },
      logger: { warn: vi.fn() },
      state: {
        snapshot,
        subscribe: (listener: (value: unknown) => void) => {
          listeners.add(listener);
          listener(snapshot);
          return () => listeners.delete(listener);
        },
      },
      studio: { browserArtifactRoot: root },
    } as unknown as FeatureHost;
    disposables = registerBrowserEvidence(host);
    return {
      admission,
      endRun: () => {
        runtime.runs[RUN] = { status: 'completed' };
        for (const listener of listeners) listener(snapshot);
      },
      extras,
      listeners,
      postExtra,
      runAgent,
    };
  }

  it('reports a run when it ends and sends a comment back to its conversation', async () => {
    const { admission, endRun, extras, postExtra, runAgent } = harness();
    await BROWSER_EVIDENCE_TAP.around(navigate, () =>
      Promise.resolve({ structured: { evidence: { timestamp: '2026-12-23T10:00:00.000Z' } } }),
    );
    expect(postExtra).not.toHaveBeenCalled();

    endRun();
    await vi.waitFor(() => {
      expect(postExtra).toHaveBeenCalledTimes(1);
    });
    const [id, message] = postExtra.mock.calls[0] ?? [];
    expect(id).toBe('browser-evidence');
    expect(message).toMatchObject({ kind: 'report', threadId: 'thread-1' });
    const [folder] = await readdir(root);
    expect(folder).toMatch(/^report-/u);

    await extras.handle(
      {
        type: 'extra',
        extra: 'browser-evidence',
        payload: {
          kind: 'comment',
          reportId: folder,
          target: { kind: 'step', stepId: 'step-1' },
          text: 'Wrong page',
        },
      },
      'panel-1',
      async () => true,
    );

    expect(runAgent).toHaveBeenCalledTimes(1);
    expect(runAgent.mock.calls[0]?.[0]).toMatchObject({
      admission,
      contextMode: 'none',
      sessionId: 'panel-1',
    });
  });

  it('stops watching once it is disposed', async () => {
    const { endRun, listeners, postExtra } = harness();
    for (const disposable of disposables) disposable.dispose();

    await BROWSER_EVIDENCE_TAP.around(navigate, () =>
      Promise.resolve({ structured: { evidence: { timestamp: '2026-12-23T10:00:00.000Z' } } }),
    );
    endRun();

    expect(listeners.size).toBe(0);
    expect(postExtra).not.toHaveBeenCalled();
    expect(await readdir(root)).toEqual([]);
  });
});
