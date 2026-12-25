import { BackendClient } from '../../src/backend/backend-client';
import { runDefinitions } from '../../src/core/runtime/runtime-read-only';
import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import { ChatService } from '../../src/services/chat-service';
import { GenerationScheduler } from '../../src/services/generation-scheduler';
import { PromptExecutionService } from '../../src/services/prompt-execution-service';
import { runtimeChatPort } from '../../src/services/runtime-chat';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import { RuntimeProtocolService } from '../../src/services/runtime-protocol-service';
import { executeRuntimeStudio } from '../../src/services/runtime-studio-execution';
import { FAKE_ACCESS_TOKEN } from '../vscode-e2e/fake-backend';

import { testRuntimeConfiguration } from './runtime-configuration';

import type { RoutingMode } from '../../src/core/configuration';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';
import type { ParityBackend } from './engine-parity-backend';

/*
 * The extension's real chat path (prompt service, queue, old chat service, new
 * engine run and event stream) wired to the parity backend. Only the editor is
 * faked: the collected files, the uploads and the panel.
 */

export const FILE = { path: 'src/answer.ts', content: 'export const answer = 42;\n' };
const digest = `sha256:${'b'.repeat(64)}`;

export const MODELS = [
  {
    key: 'anthropic:fake-claude',
    provider: 'anthropic',
    model: 'fake-claude',
    displayName: 'Fake Claude',
  },
];

const readTool = {
  schemaVersion: '2.0',
  name: 'workspace.files',
  version: '2.0.0',
  description: 'Read files.',
  operations: ['read'],
  riskClasses: ['inspect', 'workspace-write'],
  targetIds: ['target:workspace'],
  inputSchema: { type: 'object', additionalProperties: false, properties: {} },
};

export interface PanelOptions {
  readonly routingMode?: RoutingMode;
  /** False plays a workspace that offers no read tool (an untrusted one). */
  readonly readTools?: boolean;
  readonly threadId?: string;
}

/** What the person sees of one request. */
export interface Seen {
  answer?: string;
  failure?: string;
  streamed: string;
}

export function parityClient(backend: ParityBackend): BackendClient {
  return new BackendClient({
    backendUrl: backend.url,
    timeoutMs: 10_000,
    sessionVault: {
      loadBound: async () => ({
        sessionId: 'session-parity',
        tokens: { accessToken: FAKE_ACCESS_TOKEN, refreshToken: 'fake-refresh' },
      }),
    } as never,
  });
}

export function runtimeParts(client: BackendClient) {
  const transport = new BackendRuntimeTransport(() => client, {
    load: async () => undefined,
    save: async () => undefined,
    delete: async () => undefined,
  });
  return { transport, stream: new RuntimeEventStreamService(transport) };
}

export async function runStudio(client: BackendClient, input: RuntimeStudioInput): Promise<void> {
  const { transport, stream } = runtimeParts(client);
  await executeRuntimeStudio({
    input,
    manifest: { capabilities: [] },
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    router: { definitions: () => [] },
    definitions: runDefinitions([readTool] as never, input),
    policy: {},
    transport,
    stream,
    observability: { emit: () => undefined, emitUsage: () => undefined },
    journals: { save: async () => undefined },
    flagship: { steerIfActive: () => undefined },
    state: { applyRuntimeEvent: () => undefined },
    configuration: () => testRuntimeConfiguration(),
    targetRouter: () => ({}),
    fingerprint: async () => ({
      account: digest,
      workspace: digest,
      target: digest,
      policy: digest,
      files: digest,
      gitHead: digest,
    }),
    hash: () => `sha256:${'a'.repeat(64)}`,
    setActive: () => undefined,
    releaseApprovals: () => undefined,
  } as never);
}

export async function panel(backend: ParityBackend, options: PanelOptions = {}) {
  const client = parityClient(backend);
  const protocol = await new RuntimeProtocolService(() => client).negotiate();
  const seen = new Map<string, Seen>();
  const of = (requestId: string): Seen => {
    const entry = seen.get(requestId) ?? { streamed: '' };
    seen.set(requestId, entry);
    return entry;
  };
  const sessionThreads = new Map<string, string>();
  const requestSessions = new Map<string, string>();
  const scheduler = new GenerationScheduler({
    after: async () => undefined,
    before: async () => undefined,
    capacity: () => 4,
    failed: async (error, requestId) => {
      of(requestId).failure = error instanceof Error ? error.message : String(error);
    },
    queueChanged: () => undefined,
    settled: () => undefined,
  });
  const session = { isPlanMode: () => false, preparePrompt: (content: string) => content };
  const routingMode = options.routingMode ?? 'AUTO';
  const service = new PromptExecutionService({
    activateThread: (threadId: string, requestId: string) => {
      sessionThreads.set(requestSessions.get(requestId) ?? requestId, threadId);
    },
    assertAdmission: () => undefined,
    attachments: {
      acquire: async (attachments: readonly { name: string }[]) => ({
        accept: () => undefined,
        rollback: async () => undefined,
        fileIds: attachments.map((attachment) => `file-${attachment.name}`),
      }),
    },
    backend: () => client,
    captureAdmission: () => ({ session: Promise.resolve(session) }),
    chat: new ChatService(client),
    collect: async (mode: string) => {
      const files = mode === 'none' ? [] : [FILE];
      return { files, receipt: { excluded: [], included: [], totalBytes: 0, truncated: false } };
    },
    configuration: {
      read: () => ({
        ...testRuntimeConfiguration(),
        routingMode,
        selectedModel: routingMode === 'MANUAL_MODEL' ? MODELS[0]?.key : '',
      }),
    },
    conversations: {
      forgetRequest: () => undefined,
      prepare: async (sessionId: string | undefined, requestId: string) => {
        const prepared = sessionId ?? `session-${requestId}`;
        requestSessions.set(requestId, prepared);
        return prepared;
      },
      recordThread: (requestId: string, threadId: string) => {
        sessionThreads.set(requestSessions.get(requestId) ?? requestId, threadId);
      },
      threadForRequest: async (requestId: string) =>
        sessionThreads.get(requestSessions.get(requestId) ?? requestId),
    },
    generations: scheduler,
    projectRules: async () => '',
    runtimeChat: runtimeChatPort(
      { info: () => undefined, warn: () => undefined, error: () => undefined } as never,
      { execute: (input: RuntimeStudioInput) => runStudio(client, input) },
    ),
    state: {
      snapshot: {
        models: MODELS,
        workspaceReadiness: undefined,
        runtime: {
          protocolSelection: protocol,
          capabilityManifest: {
            targets: [{ capabilities: options.readTools === false ? [] : ['workspace.files'] }],
          },
        },
      },
      update: () => undefined,
    },
    view: () => ({
      postEvent: async (event: { type?: string; delta?: string }, requestId: string) => {
        if (event.type === 'CONTENT_DELTA') of(requestId).streamed += event.delta ?? '';
      },
      postCommandTurn: async () => undefined,
      postResult: async (result: { content: string }, requestId: string) => {
        of(requestId).answer = result.content;
      },
      postError: async (message: string, requestId: string) => {
        of(requestId).failure = message;
      },
      releaseRequest: () => undefined,
    }),
  } as never);
  return { client, protocol, service, scheduler, seen: of, all: () => [...seen.values()] };
}
