import { beforeEach, describe, expect, it, vi } from 'vitest';

import { registerPlatformWorkflows } from '../../src/services/features/platform-workflows-feature';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';
import type { FeatureHost } from '../../src/services/feature-host.types';

interface Item {
  readonly label: string;
  readonly description?: string;
  readonly detail?: string;
  readonly recipe?: { readonly id: string };
}

interface InputOptions {
  readonly prompt: string;
  readonly validateInput: (value: string) => string | undefined;
}

const editor = vi.hoisted(() => ({
  trusted: true,
  commands: new Map<string, () => Promise<void>>(),
  execute: vi.fn(),
  pick: vi.fn(),
  input: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  projectPolicy: vi.fn(),
}));

const catalog = vi.hoisted((): PlatformEntry[] => {
  const row = (id: string, name: string, category: PlatformEntry['category']): PlatformEntry => ({
    id,
    name,
    category,
    summary: `${name} summary.`,
    publisher: 'vendor',
    transport: { kind: 'http', url: `https://${id}.example.com/mcp` },
    signIn: { kind: 'none' },
    docsUrl: 'https://example.com/docs',
    checkedOn: '2026-12-23',
  });
  return [
    row('linear', 'Tracker', 'project-management'),
    row('notion', 'Wiki', 'documents'),
    row('sentry', 'Alerts', 'observability'),
  ];
});

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replace(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: () => editor.commands.delete(id) };
    },
    executeCommand: editor.execute,
  },
  window: {
    showQuickPick: editor.pick,
    showInputBox: editor.input,
    showInformationMessage: editor.info,
    showWarningMessage: editor.warning,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
  },
}));
vi.mock('../../src/core/platforms/platform-catalog', () => ({ PLATFORM_CATALOG: catalog }));
vi.mock('../../src/services/project-policy-service', () => ({
  ProjectPolicyService: class {
    load = editor.projectPolicy;
  },
}));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (error: unknown) {
      editor.error(error instanceof Error ? error.message : String(error));
    }
  },
}));

const server = (id: string): Record<string, unknown> => ({ url: `https://${id}.example.com/mcp` });

let settings: unknown;
let organizationPolicy: unknown;
let connected = true;
const runAgent = vi.fn();
const openChat = vi.fn();

/** Answers the recipe question, then each platform question by label. */
function choose(recipeId: string, ...platforms: (string | undefined)[]): void {
  editor.pick.mockImplementationOnce(async (items: readonly Item[]) =>
    items.find(({ recipe }) => recipe?.id === recipeId),
  );
  for (const label of platforms) {
    editor.pick.mockImplementationOnce(async (items: readonly Item[]) =>
      items.find((item) => item.label === label),
    );
  }
}

async function start(): Promise<void> {
  await editor.commands.get('clawAI.startPlatformWorkflow')?.();
}

function offered(call: number): readonly Item[] {
  return editor.pick.mock.calls[call]?.[0] as readonly Item[];
}

function prompt(): string {
  const input = runAgent.mock.calls[0]?.[0] as { content: string } | undefined;
  return input?.content ?? '';
}

beforeEach(() => {
  vi.resetAllMocks();
  editor.trusted = true;
  connected = true;
  settings = { servers: { linear: server('linear'), notion: server('notion') } };
  organizationPolicy = undefined;
  editor.projectPolicy.mockResolvedValue({});
  editor.input.mockResolvedValue('ABC-12');
  openChat.mockResolvedValue('session-1');
  const host = {
    configuration: { mcpServers: () => settings },
    state: {
      get snapshot() {
        return { connected, organizationPolicy };
      },
    },
    workspaceScope: {},
    coordinator: { openChat, runAgent },
  };
  registerPlatformWorkflows(host as unknown as FeatureHost);
});

describe('start a platform workflow', () => {
  it('opens one agent run with the chosen server and the typed value', async () => {
    choose('ticket-to-plan', 'Tracker');

    await start();

    expect(runAgent).toHaveBeenCalledOnce();
    expect(runAgent).toHaveBeenCalledWith(
      expect.objectContaining({ contextMode: 'none', sessionId: 'session-1' }),
    );
    expect(prompt()).toContain('"linear"');
    expect(prompt()).toContain('- Ticket: "ABC-12"');
  });

  it('asks for each platform of a recipe that needs two', async () => {
    choose('spec-to-backlog', 'Wiki', 'Tracker');

    await start();

    expect(prompt()).toContain('- "notion": the specification page (read only)');
    expect(prompt()).toContain('- "linear": the new tickets (read, and write with approval)');
  });

  it('connects a missing platform with the connect command, then goes on', async () => {
    settings = undefined;
    editor.execute.mockImplementation(async () => {
      settings = { servers: { linear: server('linear') } };
    });
    choose('ticket-to-plan', 'Tracker');

    await start();

    expect(editor.execute).toHaveBeenCalledWith('clawAI.connectPlatform', 'linear');
    expect(runAgent).toHaveBeenCalledOnce();
  });

  it('starts nothing when the user did not finish connecting', async () => {
    settings = undefined;
    choose('ticket-to-plan', 'Tracker');

    await start();

    expect(editor.warning).toHaveBeenCalledWith(
      'Tracker is not connected, so the workflow was not started.',
    );
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('leaves out an optional platform', async () => {
    settings = { servers: { sentry: server('sentry') } };
    choose('incident-timeline', 'Alerts', 'Continue without this platform');

    await start();

    expect(prompt()).toContain('"sentry"');
    expect(prompt()).not.toContain('the incident page (');
  });

  it('offers a server the user added under another name', async () => {
    settings = { servers: { 'my-board': server('my-board') } };
    choose('ticket-to-plan', 'my-board');

    await start();

    expect(prompt()).toContain('"my-board"');
  });

  it.each(['organization', 'project'])('never uses a server the %s denies', async (source) => {
    const deny = { allow: [], deny: [{ name: 'linear' }] };
    if (source === 'organization') organizationPolicy = { mcpServers: deny };
    else editor.projectPolicy.mockResolvedValue({ mcpServers: deny });
    choose('ticket-to-plan', 'Tracker');

    await start();

    expect(offered(1).find(({ label }) => label === 'Tracker')?.description).toBe(
      'Blocked by a policy',
    );
    expect(editor.warning).toHaveBeenCalledOnce();
    expect(editor.execute).not.toHaveBeenCalled();
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('stops when the project policy or the server settings cannot be read', async () => {
    editor.projectPolicy.mockRejectedValueOnce(new Error('broken policy'));
    choose('ticket-to-plan');
    await start();
    expect(editor.error).toHaveBeenLastCalledWith('broken policy');

    settings = { servers: { linear: { url: 'http://linear.example.com' } } };
    choose('ticket-to-plan');
    await start();
    expect(editor.error).toHaveBeenLastCalledWith(
      'Your MCP server settings are not valid, so no platform can be used.',
    );
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('stops at Escape in every question', async () => {
    editor.pick.mockResolvedValueOnce(undefined);
    await start();
    choose('ticket-to-plan', undefined);
    await start();
    choose('ticket-to-plan', 'Tracker');
    editor.input.mockResolvedValueOnce(undefined);
    await start();

    expect(openChat).not.toHaveBeenCalled();
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('refuses empty required and oversized values, and allows an empty optional one', async () => {
    choose('ticket-to-code', 'Tracker');
    await start();
    const [ticket, scope] = editor.input.mock.calls.map(([options]) => options as InputOptions);

    expect(ticket?.validateInput('  ')).toBe('Enter a value to continue.');
    expect(ticket?.validateInput('ABC-1')).toBeUndefined();
    expect(ticket?.validateInput('x'.repeat(501))).toBe('Use at most 500 characters.');
    expect(scope?.validateInput('')).toBeUndefined();
  });

  it('asks nothing in an untrusted workspace or when signed out', async () => {
    editor.trusted = false;
    await start();
    editor.trusted = true;
    connected = false;
    await start();

    expect(editor.info).toHaveBeenCalledTimes(2);
    expect(editor.pick).not.toHaveBeenCalled();
    expect(runAgent).not.toHaveBeenCalled();
  });
});
