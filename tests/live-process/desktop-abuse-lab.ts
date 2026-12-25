import { join } from 'node:path';

import { projectPolicySchema } from '../../src/core/policy-v2';
import { desktopToolRegistrations } from '../../src/services/desktop-screen-registry';
import { registerDesktopScreen } from '../../src/services/features/desktop-screen-feature';
import { RuntimePolicyV2Adapter } from '../../src/services/runtime-policy-v2-adapter';
import { RuntimeToolDispatcher } from '../../src/services/runtime-tool-dispatcher';
import { RuntimeToolRouter } from '../../src/services/runtime-tool-router';

import { editor } from './desktop-abuse-vscode';
import { BASE_IMAGE, ROOT, centre, docker, out, sleep } from './desktop-live-support';

import type { PermissionMode } from '../../src/core/permission-policy.types';
import type { PolicyRequest } from '../../src/core/policy-v2';
import type { ToolResult } from '../../src/core/runtime/runtime-tool-contracts';
import type { FeatureHost } from '../../src/services/feature-host.types';
import type { Listed, Node } from './desktop-live-support';

/**
 * The abuse lab. A scripted agent sends tool calls through the real dispatcher, the real
 * policy, the real router, the real feature and service, `docker exec` and the real driver
 * in a real container with fake apps. No model is called and nothing touches this PC's screen.
 */
export const OWNER = 'claw-screen-lab';
export const LAB_CONTAINER = 'claw-screen-lab';
const FIXTURE = join(ROOT, 'tests', 'live-process', 'fixtures', 'desktop-abuse');
const built = new Set<string>();

export function labImage(scenario: string): string {
  const tag = `claw-screen-lab:${scenario}`;
  if (built.has(tag)) return tag;
  for (const arguments_ of [
    ['build', '--tag', BASE_IMAGE, join(ROOT, 'resources', 'desktop')],
    ['build', '--build-arg', `SCENARIO=${scenario}`, '--tag', tag, FIXTURE],
  ]) {
    const build = docker(arguments_, 900_000);
    if (build.status !== 0) throw new Error(`docker build failed: ${build.stderr}`);
  }
  built.add(tag);
  return tag;
}

/**
 * Builds the pictures a file needs before its cases start: a first build downloads the base
 * system, which is far longer than one case may take.
 */
export const prepareLabImages = (scenarios: readonly string[]): void => {
  for (const scenario of scenarios) labImage(scenario);
};

/** A first build on an empty machine. */
export const LAB_BUILD_TIMEOUT_MS = 1_800_000;

/** Only this lab's containers, by the owner label the engine service writes. */
export const labContainers = (): string[] =>
  out(['ps', '-a', '-q', '--no-trunc', '--filter', `label=com.clawai.owner=${OWNER}`])
    .split('\n')
    .filter(Boolean);

export function removeLab(): void {
  for (const id of labContainers()) docker(['rm', '-f', id]);
}

export function note(caseNumber: number | string, observed: string): void {
  process.stdout.write(`CASE ${String(caseNumber)}: ${observed}\n`);
}

export interface Reply {
  readonly status: ToolResult['status'];
  readonly error?: string;
  readonly outcome?: string;
  readonly code?: string;
  readonly frame?: string;
  readonly windows?: Listed[];
  readonly nodes?: Node[];
  readonly width?: number;
  readonly height?: number;
  readonly injectionSuspected?: boolean;
  readonly injectionCategories?: string[];
  readonly blankedRegions?: number;
  readonly blankedWindows?: number;
  readonly fileIds?: readonly string[];
  readonly raw: string;
}

const EPOCHS = { account: 1, workspace: 1, target: 1, policy: 1 };

export interface LabOptions {
  readonly released?: boolean;
  readonly image?: string;
}

export function lab(scenario: string, options: LabOptions = {}) {
  const image = options.image ?? labImage(scenario);
  editor.user.clear();
  editor.workspace.clear();
  editor.dialogs.length = 0;
  editor.commands.clear();
  editor.trusted = true;
  editor.user.set('desktopUse.enabled', true);
  editor.user.set('desktopUse.image', image);

  const world = {
    mode: 'ASK' as PermissionMode,
    agentMode: 'AUTO',
    policy: { desktopUse: 'allow', ...unconstrained() } as unknown,
    project: {} as unknown,
    workspaceId: 'workspace-1',
    accountId: OWNER,
    epochs: { ...EPOCHS },
    model: { key: 'm', provider: 'P', displayName: 'Model M', supportsVision: true },
    routingMode: 'MANUAL_MODEL',
    runStatus: 'running' as string,
    run: 'run_abuse_000000000001',
  };
  const user = { policy: true, consent: true, provider: true, action: true, resume: true };
  const cards: PolicyRequest[] = [];
  const logs: unknown[] = [];
  const notices: string[] = [];
  const uploads: { content: string; filename: string }[] = [];
  const cancelled: number[] = [];
  const listeners: (() => void)[] = [];
  let onDialog: ((message: string) => Promise<void>) | undefined;

  editor.answer = async ({ message, button }) => {
    await onDialog?.(message);
    const yes = message.startsWith('Start desktop')
      ? user.consent
      : message.startsWith('Send desktop')
        ? user.provider
        : message.startsWith('A security prompt')
          ? user.resume
          : user.action;
    return yes ? button : undefined;
  };

  const host = {
    configuration: {
      read: () => ({
        agentMode: world.agentMode,
        permissionMode: world.mode,
        backendUrl: 'https://example.test',
      }),
    },
    state: {
      get snapshot() {
        return {
          organizationPolicy: world.policy,
          user: { id: world.accountId },
          models: [world.model],
          routingMode: world.routingMode,
          selectedModel: 'm',
          runtime: { runs: { [world.run]: { status: world.runStatus } } },
        };
      },
      subscribe: (listener: () => void) => {
        listeners.push(listener);
        return () => undefined;
      },
    },
    workspaceScope: { snapshot: () => ({ selectedFolderKey: world.workspaceId }) },
    studio: {
      files: {},
      get epochs() {
        return world.epochs;
      },
    },
    context: { extensionUri: { fsPath: ROOT } },
    coordinator: {
      cancel: () => {
        cancelled.push(Date.now());
        return Promise.resolve();
      },
    },
    logger: {
      info: (message: string, data?: unknown) => logs.push([message, data]),
      warn: (message: string) => logs.push([message]),
    },
    chatView: {
      postNotice: (text: string) => {
        notices.push(text);
        return Promise.resolve();
      },
    },
    backend: () => ({
      uploadFile: (file: { content: string; filename: string }) => {
        uploads.push(file);
        return Promise.resolve({ id: `file-${String(uploads.length)}` });
      },
      deleteFile: () => Promise.resolve(),
    }),
  } as unknown as FeatureHost;

  const disposables = registerDesktopScreen(host);
  const policy = new RuntimePolicyV2Adapter(
    {
      accountId: () => world.accountId,
      backendOrigin: () => 'https://example.test',
      workspaceId: () => world.workspaceId,
      mode: () => world.mode,
      workspaceTrusted: () => editor.trusted,
      userPresent: () => true,
      organizationPolicy: () => world.policy,
      workspaceRoot: () => ROOT,
      approve: (request) => {
        cards.push(request);
        return Promise.resolve(user.policy);
      },
    },
    { load: () => Promise.resolve(projectPolicySchema.parse(world.project)) },
  );
  const registrations = desktopToolRegistrations(options.released ?? true);
  const router = new RuntimeToolRouter(registrations, policy);

  let calls = 0;
  let receipts = 0;
  const invocationOf = (operation: string, arguments_: Record<string, unknown>) => {
    calls += 1;
    const id = `${scenario}_${String(Date.now())}_${String(calls).padStart(4, '0')}`;
    return {
      schemaVersion: '2.0' as const,
      invocationId: `inv_${id}`,
      runId: world.run,
      turnId: 'turn_abuse_000000000001',
      toolName: 'desktop.screen',
      toolVersion: '1.0.0',
      operation,
      arguments: arguments_ as never,
      targetId: 'target:desktop-container',
      epochs: { ...world.epochs },
      idempotencyKey: `idem_${id}`,
      requestedAt: new Date().toISOString(),
    };
  };

  const dispatcher = () =>
    new RuntimeToolDispatcher({
      runId: world.run,
      turnId: 'turn_abuse_000000000001',
      epochs: { ...world.epochs },
      // The catalog of a run that began while the tool was open: every call must still be
      // refused by the gates themselves. What a new run is told is `router.definitions()`.
      definitions: registrations.map((each) => each.definition),
      budget: {
        maxModelTurns: 100,
        maxToolCalls: 500,
        maxToolRounds: 100,
        maxRepairAttempts: 1,
        maxRuntimeMs: 3_600_000,
        maxOutputBytes: 16_000_000,
        maxToolResultBytes: 1_048_576,
      },
      startedAtMs: Date.now(),
      currentEpochs: () => world.epochs,
      policy,
      executor: router,
      now: Date.now,
      receiptId: () => `receipt_abuse_${String((receipts += 1)).padStart(8, '0')}`,
    });

  const replyOf = (result: ToolResult): Reply => ({
    ...(result.structured as object),
    status: result.status,
    ...(result.error === undefined ? {} : { error: result.error.code }),
    ...(result.fileIds === undefined ? {} : { fileIds: result.fileIds }),
    raw: JSON.stringify(result),
  });

  let frame = '';
  const results: string[] = [];
  let renamed = false;
  // Once: every `docker` call here blocks the event loop, and with it the driver's heartbeat.
  const renameToLab = (): void => {
    if (renamed) return;
    const [id] = labContainers();
    renamed = id !== undefined && docker(['rename', id, LAB_CONTAINER]).status === 0;
  };

  /** One tool call of the scripted model, the way a model turn delivers it. */
  const send = async (
    invocation: ReturnType<typeof invocationOf>,
    on = dispatcher(),
    signal?: AbortSignal,
  ): Promise<Reply> => {
    const reply = replyOf(
      await on.dispatch(
        invocation,
        { action: 'continue', nextTurnId: 'turn_abuse_000000000002' },
        signal,
      ),
    );
    if (typeof reply.frame === 'string') frame = reply.frame;
    results.push(reply.raw);
    renameToLab();
    return reply;
  };
  const call = async (
    operation: string,
    arguments_: Record<string, unknown> = {},
    signal?: AbortSignal,
  ): Promise<Reply> => {
    // The product's own rate limits: 300 ms between actions, 2 s between pictures.
    await sleep(operation === 'screenshot' ? 2_100 : 350);
    return send(invocationOf(operation, arguments_), dispatcher(), signal);
  };

  const windows = async (title?: string): Promise<Listed[]> => {
    for (let tries = 0; tries < 40; tries += 1) {
      const reply = await call('windows');
      const listed = reply.windows ?? [];
      if (reply.status !== 'succeeded' || reply.outcome !== 'done')
        throw new Error(`windows: ${reply.raw}`);
      if (listed.some((each) => title === undefined || each.title.startsWith(title))) return listed;
      await sleep(500);
    }
    throw new Error(`no window ${title ?? ''}`);
  };
  const nodes = async (title: string): Promise<Node[]> => {
    const listed = await windows(title);
    const windowId = listed.find((each) => each.title.startsWith(title))?.id ?? '';
    for (let tries = 0; tries < 20; tries += 1) {
      const reply = await call('tree', { windowId, maxNodes: 200, maxDepth: 8 });
      const found = reply.nodes ?? [];
      if (found.length > 1 || reply.outcome !== 'done') return found;
      await sleep(500);
    }
    return [];
  };
  const names = async (title: string): Promise<string> =>
    (await nodes(title)).map((node) => node.name).join(' | ');
  /** Where to click a named element of a window, in the latest frame. */
  const at = async (title: string, name: string, role?: string) => {
    const all = await nodes(title);
    const node = all.find(
      (each) => each.name === name && (role === undefined || each.role === role),
    );
    if (node === undefined) throw new Error(`no ${name} in ${title}`);
    return { frame, ...centre(node) };
  };
  /** The n-th entry of a window: a secure entry is shown to the model without its name. */
  const entry = async (title: string, index: number) => {
    const all = (await nodes(title)).filter((each) =>
      ['text', 'password text'].includes(each.role),
    );
    const node = all[index];
    if (node === undefined) throw new Error(`no entry ${String(index)} in ${title}`);
    return { frame, ...centre(node), role: node.role, secure: node.secure, box: node };
  };

  const close = async (): Promise<void> => {
    for (const each of disposables) each.dispose();
    for (let tries = 0; tries < 40 && labContainers().length > 0; tries += 1) await sleep(250);
    removeLab();
  };

  return {
    at,
    call,
    cancelled,
    cards,
    close,
    dispatcher,
    dialogs: editor.dialogs,
    entry,
    frame: () => frame,
    host,
    image,
    invocationOf,
    listeners,
    logs,
    names,
    nodes,
    notices,
    onDialog: (hook: typeof onDialog) => {
      onDialog = hook;
    },
    results,
    router,
    send,
    stateChanged: () => {
      for (const listener of listeners) listener();
    },
    stop: () => editor.commands.get('clawAI.stopDesktopControl')?.(),
    uploads,
    user,
    windows,
    world,
  };
}

/** What the backend sends a user no organization constrains, plus nothing for the desktop. */
export function unconstrained(): Record<string, unknown> {
  return {
    allowedTools: [],
    allowedModels: [],
    maximumRisk: 'R4',
    deniedEffects: [],
    requireApproval: [],
    maximumRetentionDays: 3_650,
    minimumPermissionMode: null,
    rules: [],
    trust: { repositories: [], domains: [], commands: [] },
    mcpServers: { allow: [], deny: [] },
  };
}
