import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: { isTrusted: true },
  window: { showWarningMessage: vi.fn() },
}));

import { webText } from '../../src/core/web-text';
import { AgentRunService } from '../../src/services/agent-run-service';
import { ChatService, type ChatBackendPort } from '../../src/services/chat-service';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import { confirmSafeEdits } from '../../src/services/safe-edit-confirmation';
import { SafeEditService } from '../../src/services/safe-edit-service';
import { SessionControlService } from '../../src/services/session-control-service';

import type { PermissionMode } from '../../src/core/permission-policy.types';
import type { PolicyRequest } from '../../src/core/policy-v2';
import type { ResearchMode } from '../../src/core/research-mode';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type {
  AgentRunContextPort,
  AgentRunInput,
} from '../../src/services/agent-run-service.types';

const MODES: readonly PermissionMode[] = [
  'ASK',
  'MANUAL',
  'AUTO_EDIT',
  'EDIT_AUTOMATICALLY',
  'AUTONOMOUS_SCOPED',
  'BYPASS_PERMISSIONS',
  'ENTERPRISE_LOCKED',
];

beforeEach(() => {
  webText.use(undefined);
});

/** A server answer as the older engine streams it, with an edit plan in it. */
function backend(events: readonly Record<string, unknown>[] = []): ChatBackendPort {
  const plan = {
    summary: 'Change',
    files: [{ path: 'src/a.txt', operation: 'create', content: 'from the answer\n' }],
    commands: [],
  };
  const frames = [
    ...events,
    { type: 'content_delta', delta: JSON.stringify(plan) },
    { type: 'done' },
  ];
  return {
    createThread: async () => ({ id: 'thread-web' }),
    openStream: async () =>
      new Response(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')),
    sendMessage: async () => ({ id: 'message-1' }),
  };
}

/** The older engine from the request to the write, with the real approval policy. */
async function oldEngine(
  permissionMode: PermissionMode,
  options: {
    research?: ResearchMode;
    threadId?: string;
    events?: readonly Record<string, unknown>[];
    answer?: boolean;
  } = {},
) {
  // Ask and Strict also ask before generating the edit; only the write is answered here.
  const approve = vi.fn(async (request: { kind: string }) =>
    request.kind === 'editGeneration' ? true : (options.answer ?? true),
  );
  const write = vi.fn(async () => true);
  const session = new SessionControlService(
    { snapshot: {}, update: () => undefined } as never,
    {
      read: () => ({ agentMode: 'AUTO', permissionMode }),
      outputStyle: () => 'default',
    } as never,
    { request: approve },
  );
  const edits = new SafeEditService(
    {
      isTrusted: () => true,
      preview: async () => ({
        workspaceFolderUri: '',
        previews: [{ path: 'src/a.txt', before: null, after: 'from the answer\n' }],
      }),
      applyAtomically: write,
    },
    (previews, summary, held, signal) =>
      confirmSafeEdits({ stage: () => 'preview-1' }, held ?? session, previews, summary, signal),
  );
  const context: AgentRunContextPort = {
    resolve: () => 'none',
    collect: async () => ({
      files: [],
      receipt: { excluded: [], included: [], totalBytes: 0, truncated: false },
    }),
    projectRules: async () => '',
  };
  const run = new AgentRunService(
    context,
    session,
    new ChatService(backend(options.events)),
    edits,
  );
  const input = {
    content: 'update src/a.txt with what the web says',
    contextMode: 'none',
    configuration: { permissionMode },
    selection: { routingMode: 'AUTO' },
    signal: new AbortController().signal,
    ...(options.research === undefined ? {} : { researchMode: options.research }),
    ...(options.threadId === undefined ? {} : { threadId: options.threadId }),
  } as unknown as AgentRunInput;
  const result = await run.run(input, {
    onEvent: () => undefined,
    onPhase: () => undefined,
    onThread: () => undefined,
  });
  return { approve, write, result };
}

describe('the older engine after web research', () => {
  it.each(MODES)('asks before writing a researched edit in %s', async (mode) => {
    const { approve, write } = await oldEngine(mode, { research: 'SEARCH', answer: false });

    expect(approve).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'webTextFinalDiff' }),
      expect.any(AbortSignal),
    );
    expect(write).not.toHaveBeenCalled();
  });

  it('asks when the server searched without being told to', async () => {
    const { approve } = await oldEngine('AUTONOMOUS_SCOPED', {
      events: [{ type: 'research_started' }],
    });

    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('asks in a later turn of a conversation that was researched', async () => {
    await new ChatService(backend()).send(
      {
        content: 'search it',
        context: [],
        routingMode: 'AUTO',
        researchMode: 'SEARCH',
        threadId: 'thread-web',
      },
      () => undefined,
    );

    const { approve } = await oldEngine('BYPASS_PERMISSIONS', { threadId: 'thread-web' });

    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('writes without asking in Autonomous Scoped when nothing came from the web', async () => {
    const { approve, write } = await oldEngine('AUTONOMOUS_SCOPED', { research: 'NONE' });

    expect(approve).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
  });
});

function newEngine(mode: PermissionMode) {
  const approve = vi.fn(async (_request: PolicyRequest) => true);
  const adapter = new RuntimePolicyV2Adapter(
    {
      accountId: () => 'account:test',
      backendOrigin: () => 'https://claw.local',
      workspaceId: () => 'workspace:test',
      workspaceRoot: () => 'D:/workspace-that-is-not-there',
      mode: () => mode,
      workspaceTrusted: () => true,
      userPresent: () => true,
      organizationPolicy: () => undefined,
      protectedPaths: () => [],
      threadOfRun: (runId) => (runId.startsWith('runtime:a') ? 'thread-a' : 'thread-b'),
      approve,
    },
    {
      load: async () => ({ deniedEffects: [], maximumRisk: 'R4', requireApproval: [], rules: [] }),
    },
  );
  return { adapter, approve };
}

let sequence = 0;

function call(toolName: string, operation: string, runId = 'runtime:a-1'): ToolInvocation {
  sequence += 1;
  const args =
    toolName === 'workspace.web'
      ? { query: 'how to' }
      : toolName === 'workspace.command'
        ? { executable: 'node', arguments: ['-v'] }
        : { path: 'src/a.txt', content: 'x' };
  return {
    schemaVersion: '2.0',
    invocationId: `invocation:web-${String(sequence)}`,
    runId,
    turnId: 'turn:web-0001',
    toolName,
    toolVersion: '1.0.0',
    operation,
    arguments: args,
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: `idempotency:web-${String(sequence)}`,
    requestedAt: '2026-12-24T08:00:00.000Z',
  };
}

const write = (runId?: string) => call('workspace.files', 'create', runId);
const command = (runId?: string) => call('workspace.command', 'run', runId);
const search = (runId?: string) => call('workspace.web', 'search', runId);

describe('the new engine after web research', () => {
  it.each(MODES)('asks before a write and a command in %s', async (mode) => {
    const { adapter, approve } = newEngine(mode);
    await adapter.evaluate(search());
    approve.mockClear();

    await adapter.evaluate(write());
    await adapter.evaluate(command());

    expect(approve).toHaveBeenCalledTimes(2);
    expect(approve.mock.calls[0]?.[0].subject?.webText).toBe(true);
  });

  it('holds it over a later run of the same conversation, not over another one', async () => {
    const { adapter, approve } = newEngine('AUTONOMOUS_SCOPED');
    await adapter.evaluate(search('runtime:a-1'));

    await adapter.evaluate(write('runtime:a-2'));
    await adapter.evaluate(write('runtime:b-1'));

    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('holds it over a conversation the older engine researched', async () => {
    const { adapter, approve } = newEngine('BYPASS_PERMISSIONS');
    webText.mark('thread-a');

    await adapter.evaluate(write());

    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('leaves Autonomous Scoped as it was without web text', async () => {
    const { adapter, approve } = newEngine('AUTONOMOUS_SCOPED');

    await adapter.evaluate(write());
    await adapter.evaluate(command());

    expect(approve).not.toHaveBeenCalled();
  });

  it('lets a capability of an asked write be consumed', async () => {
    const { adapter } = newEngine('AUTONOMOUS_SCOPED');
    webText.mark('thread-a');
    const invocation = write();
    await adapter.evaluate(invocation);

    expect(() => {
      adapter.consumeCapability(invocation);
    }).not.toThrow();
  });
});

describe('a helper agent', () => {
  it('that reads the web marks the conversation that started it', async () => {
    const adapter = new RuntimePolicyV2Adapter(
      {
        accountId: () => 'account:test',
        backendOrigin: () => 'https://claw.local',
        workspaceId: () => 'workspace:test',
        workspaceRoot: () => 'D:/workspace-that-is-not-there',
        mode: () => 'AUTONOMOUS_SCOPED',
        workspaceTrusted: () => true,
        userPresent: () => true,
        organizationPolicy: () => undefined,
        protectedPaths: () => [],
        ownerRun: () => 'runtime:a-1',
        threadOfRun: (runId) => (runId === 'runtime:a-1' ? 'thread-a' : undefined),
        approve: async () => true,
      },
      {
        load: async () => ({
          deniedEffects: [],
          maximumRisk: 'R4',
          requireApproval: [],
          rules: [],
        }),
      },
    );

    await adapter.evaluate(search('runtime:child'));

    expect(webText.holds('thread-a')).toBe(true);
  });
});

describe('what is remembered', () => {
  it('survives a new window', () => {
    const kept = new Map<string, unknown>();
    const store = {
      get: (key: string) => kept.get(key),
      update: async (key: string, value: unknown) => {
        kept.set(key, value);
      },
    };
    webText.use(store);
    webText.mark('thread-1', undefined);
    webText.use(undefined);
    expect(webText.holds('thread-1')).toBe(false);
    webText.use(store);

    expect(webText.holds(undefined, 'thread-1')).toBe(true);
  });
});
