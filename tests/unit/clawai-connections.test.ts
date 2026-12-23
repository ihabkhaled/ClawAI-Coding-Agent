import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError, BackendSessionExpiredError } from '../../src/backend/backend-errors';
import { MCP_MAX_RESULT_TEXT_CHARACTERS } from '../../src/core/mcp/mcp.constants';
import { ClawAiConnections } from '../../src/services/clawai-connections';
import {
  connectionServerName,
  connectionServers,
  isConnectionServer,
} from '../../src/services/clawai-connections-servers';
import { ClawAiConnectionSession } from '../../src/services/clawai-connections-session';
import { CLAWAI_SCHEMA_MAX } from '../../src/services/clawai-connections.constants';
import { fakeGenericToken } from '../helpers/fake-secrets';

import {
  consentResponse,
  INVOKE_URL,
  okResponse,
  ports,
  REQUEST_ID,
  source,
  view,
} from './clawai-connections.helpers';

import type { McpServerConfig, McpSession } from '../../src/core/mcp/mcp.types';

const ref = { kind: 'PLUGIN', id: source().id, slug: 'github' } as const;
const noMore = { kind: 'SERVER', id: 'srv', slug: 'mine' } as const;

function session(overrides: Parameters<typeof ports>[0] = {}) {
  const p = ports(overrides);
  return { p, s: new ClawAiConnectionSession(ref, p) };
}

describe('server names and the config of each source', () => {
  it('names a server after the platform and refuses a name the registry would not accept', () => {
    expect(connectionServerName('github')).toBe('clawai-github');
    expect(connectionServerName('a'.repeat(80))).toBeUndefined();
    expect(connectionServerName('bad name')).toBeUndefined();
  });

  it('makes one plugin-origin http server per source, with no header, credential or OAuth block', () => {
    const built = connectionServers(view(source(), source({ id: 'x', slug: 'slack' })), INVOKE_URL);
    expect(built.servers.map((server) => server.name)).toEqual(['clawai-github', 'clawai-slack']);
    for (const server of built.servers) {
      expect(server).toEqual({
        name: server.name,
        origin: 'plugin',
        transport: 'http',
        url: INVOKE_URL,
        headers: {},
      });
    }
  });

  it('skips a second source with the same short name', () => {
    const built = connectionServers(view(source(), source({ id: 'other' })), INVOKE_URL);
    expect(built.servers).toHaveLength(1);
  });

  it('knows only the servers it made: a repository server with the same name is not one', () => {
    const built = connectionServers(view(), INVOKE_URL);
    const [ours] = built.servers;
    if (ours === undefined) throw new Error('fixture');
    expect(isConnectionServer(ours, INVOKE_URL, built.sources)).toBe(true);
    expect(isConnectionServer({ ...ours, origin: 'workspace' }, INVOKE_URL, built.sources)).toBe(
      false,
    );
    expect(isConnectionServer({ ...ours, origin: 'user' }, INVOKE_URL, built.sources)).toBe(false);
    expect(
      isConnectionServer({ ...ours, url: 'https://elsewhere.test/mcp' }, INVOKE_URL, built.sources),
    ).toBe(false);
    expect(isConnectionServer({ ...ours, name: 'clawai-unknown' }, INVOKE_URL, built.sources)).toBe(
      false,
    );
  });
});

describe('listing tools', () => {
  it('writes the risk first and keeps the schema as text', async () => {
    const { s } = session();
    const tools = await s.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(['list_issues', 'create_issue']);
    expect(tools[0]?.description.startsWith('[risk-read]')).toBe(true);
    expect(tools[1]?.description.startsWith('[risk-write]')).toBe(true);
    expect(JSON.parse(tools[0]?.inputSchema ?? '{}')).toMatchObject({ type: 'object' });
  });

  it('replaces an oversized schema by a plain object schema', async () => {
    const big = source();
    const [first] = big.tools;
    if (first === undefined) throw new Error('fixture');
    first.inputSchema = { description: 'x'.repeat(CLAWAI_SCHEMA_MAX + 10) };
    const { s } = session({ tools: () => Promise.resolve(view(big)) });
    expect((await s.listTools())[0]?.inputSchema).toBe('{"type":"object"}');
  });

  it('offers nothing when the source is gone or the server cannot be read', async () => {
    expect(await session({ tools: () => Promise.resolve(undefined) }).s.listTools()).toEqual([]);
    expect(
      await session({ tools: () => Promise.resolve(view(source({ id: 'other' }))) }).s.listTools(),
    ).toEqual([]);
  });
});

describe('a call that needs no question', () => {
  it('runs a READ tool on the server and returns its text as untrusted output', async () => {
    const { p, s } = session();
    const result = await s.callTool('list_issues', { repo: 'a/b' }, 5_000);
    expect(result).toEqual({ text: 'done', truncated: false, isError: false, omittedParts: [] });
    expect(p.invoke).toHaveBeenCalledWith({
      installId: ref.id,
      toolName: 'list_issues',
      args: { repo: 'a/b' },
      callId: 'vsc-call-0001',
      surface: 'vscode',
      tainted: true,
    });
    expect(p.ask).not.toHaveBeenCalled();
  });

  it('addresses an own server by serverId', async () => {
    const own = source({ kind: 'SERVER', id: 'srv', slug: 'mine' });
    const p = ports({ tools: () => Promise.resolve(view(own)) });
    await new ClawAiConnectionSession(noMore, p).callTool('list_issues', {}, 5_000);
    expect(p.invoke).toHaveBeenCalledWith(expect.objectContaining({ serverId: 'srv' }));
    expect(p.invoke.mock.calls[0]?.[0]).not.toHaveProperty('installId');
  });

  it('redacts a secret-shaped value in the result and bounds its size', async () => {
    const secret = `ghp_${fakeGenericToken(36)}`;
    const long = 'x'.repeat(MCP_MAX_RESULT_TEXT_CHARACTERS + 50);
    const { s } = session({
      invoke: () => Promise.resolve(okResponse(`${secret} ${long}`)),
    });
    const result = await s.callTool('list_issues', {}, 5_000);
    expect(result.text).not.toContain(secret);
    expect(result.truncated).toBe(true);
  });

  it('says plainly that a platform is not connected, and calls nothing', async () => {
    const off = source({ state: 'NOT_CONNECTED', connected: false });
    const { p, s } = session({ tools: () => Promise.resolve(view(off)) });
    const result = await s.callTool('list_issues', {}, 5_000);
    expect(result).toMatchObject({ isError: true, text: 'not connected: GitHub' });
    expect(p.invoke).not.toHaveBeenCalled();
  });

  it('refuses a tool the server does not list, and a source that vanished', async () => {
    expect((await session().s.callTool('delete_repo', {}, 5_000)).text).toBe(
      'no tool: delete_repo',
    );
    const gone = session({ tools: () => Promise.resolve(undefined) });
    expect((await gone.s.callTool('list_issues', {}, 5_000)).isError).toBe(true);
    expect(gone.p.invoke).not.toHaveBeenCalled();
  });

  it('turns a server refusal into an error text with its code, never a raw message', async () => {
    const { s } = session({
      invoke: () =>
        Promise.reject(
          new BackendRequestError('internal detail 10.0.0.5', 429, true, {
            code: 'PLUGIN_RATE_LIMITED',
          }),
        ),
    });
    const result = await s.callTool('list_issues', {}, 5_000);
    expect(result).toMatchObject({ isError: true, text: 'failed: GitHub PLUGIN_RATE_LIMITED' });
    expect(result.text).not.toContain('10.0.0.5');
  });

  it('uses the status when the server gave no code', async () => {
    const { s } = session({
      invoke: () => Promise.reject(new BackendRequestError('x', 503, true)),
    });
    expect((await s.callTool('list_issues', {}, 5_000)).text).toBe('failed: GitHub HTTP_503');
  });

  it('lets an ended session through, so the user is asked to sign in again', async () => {
    const { s } = session({ invoke: () => Promise.reject(new BackendSessionExpiredError()) });
    await expect(s.callTool('list_issues', {}, 5_000)).rejects.toBeInstanceOf(
      BackendSessionExpiredError,
    );
  });

  it('reports a status that is not OK with the server text, marked as an error', async () => {
    const { s } = session({
      invoke: () =>
        Promise.resolve(okResponse('quota used', { status: 'QUOTA_EXCEEDED', errorCode: 'Q' })),
    });
    const result = await s.callTool('list_issues', {}, 5_000);
    expect(result.isError).toBe(true);
    expect(result.text).toBe('failed: GitHub Q\nquota used');
  });

  it('stops waiting when the run is stopped', async () => {
    const controller = new AbortController();
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const { s } = session({
      invoke: () => {
        markStarted();
        return new Promise(() => undefined);
      },
    });
    const pending = s.callTool('list_issues', {}, 60_000, controller.signal);
    await started;
    controller.abort();
    await expect(pending).rejects.toThrow('stopped');
  });

  it('gives up after the time limit of the call', async () => {
    vi.useFakeTimers();
    try {
      const { s } = session({ invoke: () => new Promise(() => undefined) });
      const pending = s.callTool('list_issues', {}, 1_000);
      const assertion = expect(pending).rejects.toThrow('did not answer');
      await vi.advanceTimersByTimeAsync(1_500);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the consent question', () => {
  function asking(answerLabel: string, extra: Parameters<typeof ports>[0] = {}) {
    let calls = 0;
    return session({
      answer: { kind: 'option', label: answerLabel },
      invoke: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? consentResponse() : okResponse('created'));
      },
      ...extra,
    });
  }

  it('asks on the approval card, sends the choice and repeats the same call id with the request id', async () => {
    const { p, s } = asking('Allow once');
    const result = await s.callTool('create_issue', { title: 'x' }, 5_000);
    expect(result.text).toBe('created');
    expect(p.decide).toHaveBeenCalledWith(REQUEST_ID, 'ALLOW_ONCE', false);
    const [first, second] = p.invoke.mock.calls.map(([body]) => body);
    expect(first?.callId).toBe(second?.callId);
    expect(first).not.toHaveProperty('consentRequestId');
    expect(second?.consentRequestId).toBe(REQUEST_ID);
    expect(second?.args).toEqual({ title: 'x' });
  });

  it('shows what would be sent, with the risk, and no more than four options', async () => {
    const { p, s } = asking('Allow once', { conversationId: () => 'chat-1' });
    await s.callTool('create_issue', { title: 'x' }, 5_000);
    const [question] = p.asked;
    expect(question?.question).toContain('create_issue');
    expect(question?.question).toContain('risk-write');
    expect(question?.question).toContain('Broken build');
    expect(question?.options.map((option) => option.label)).toEqual([
      'Allow once',
      'Allow in this chat',
      'Always allow',
      'Deny',
    ]);
    expect(question?.allowOther).toBe(false);
  });

  it('offers no "this chat" without a known chat, and no "always" for a tool that needs a second confirmation', async () => {
    const own = ports({
      invoke: vi
        .fn()
        .mockResolvedValueOnce(
          consentResponse({ allowChat: true, always: true, alwaysNeedsConfirmation: true }),
        )
        .mockResolvedValueOnce(okResponse('ok')),
    });
    await new ClawAiConnectionSession(ref, own).callTool('create_issue', {}, 5_000);
    expect(own.asked[0]?.options.map((option) => option.label)).toEqual(['Allow once', 'Deny']);
  });

  it('sends the chat choice only when a chat is known', async () => {
    const { p, s } = asking('Allow in this chat', { conversationId: () => 'chat-1' });
    await s.callTool('create_issue', {}, 5_000);
    expect(p.decide).toHaveBeenCalledWith(REQUEST_ID, 'ALLOW_CHAT', false);
    expect(p.invoke.mock.calls[0]?.[0]).toMatchObject({ conversationId: 'chat-1' });
  });

  it('runs nothing when the user denies, and tells the server so', async () => {
    const { p, s } = asking('Deny');
    const result = await s.callTool('create_issue', {}, 5_000);
    expect(result).toMatchObject({ isError: true, text: 'declined: create_issue' });
    expect(p.decide).toHaveBeenCalledWith(REQUEST_ID, 'DENY', false);
    expect(p.invoke).toHaveBeenCalledTimes(1);
  });

  it('treats a dismissed card, or an answer it did not offer, as a no', async () => {
    const dismissed = asking('x', { answer: { kind: 'dismissed' } });
    expect((await dismissed.s.callTool('create_issue', {}, 5_000)).isError).toBe(true);
    expect(dismissed.p.decide).toHaveBeenCalledWith(REQUEST_ID, 'DENY', false);
    const forged = asking('Delete everything');
    expect((await forged.s.callTool('create_issue', {}, 5_000)).text).toBe(
      'declined: create_issue',
    );
    expect(forged.p.invoke).toHaveBeenCalledTimes(1);
  });

  it('runs nothing when the answer cannot be sent (the request expired)', async () => {
    const { p, s } = asking('Allow once', { decide: () => Promise.reject(new Error('410')) });
    const result = await s.callTool('create_issue', {}, 5_000);
    expect(result).toMatchObject({ isError: true, text: 'expired: create_issue' });
    expect(p.invoke).toHaveBeenCalledTimes(1);
  });

  it('asks only once: a second consent answer to the repeated call ends it', async () => {
    const { p, s } = session({ invoke: () => Promise.resolve(consentResponse()) });
    const result = await s.callTool('create_issue', {}, 5_000);
    expect(result.text).toBe('no consent card: create_issue');
    expect(p.ask).toHaveBeenCalledTimes(1);
    expect(p.invoke).toHaveBeenCalledTimes(2);
  });

  it('says so when the server could not raise a card', async () => {
    const { p, s } = session({
      invoke: () => Promise.resolve({ ...consentResponse(), consent: null }),
    });
    expect((await s.callTool('create_issue', {}, 5_000)).text).toBe(
      'no consent card: create_issue',
    );
    expect(p.ask).not.toHaveBeenCalled();
  });
});

describe('ClawAiConnections', () => {
  function connections(
    overrides: {
      enabled?: boolean;
      tools?: () => Promise<ReturnType<typeof view> | undefined>;
      url?: string | undefined;
    } = {},
  ) {
    const fetchTools = vi.fn(overrides.tools ?? (() => Promise.resolve(view())));
    const { invoke, decide, ask, labels, newCallId } = ports();
    let now = 1_000;
    const manager = new ClawAiConnections({
      enabled: () => overrides.enabled ?? true,
      invokeUrl: () => ('url' in overrides ? overrides.url : INVOKE_URL),
      fetchTools,
      ports: { invoke, decide, ask, labels, newCallId },
      now: () => now,
    });
    return { manager, fetchTools, tick: (ms: number) => (now += ms) };
  }

  it('adds nothing until the user switched it on, and asks the server nothing', async () => {
    const { manager, fetchTools } = connections({ enabled: false });
    expect((await manager.pluginConfig()).servers).toEqual([]);
    expect(fetchTools).not.toHaveBeenCalled();
  });

  it('adds nothing while no server is configured, when signed out, or with an older server', async () => {
    expect((await connections({ url: undefined }).manager.pluginConfig()).servers).toEqual([]);
    expect(
      (await connections({ tools: () => Promise.resolve(undefined) }).manager.pluginConfig())
        .servers,
    ).toEqual([]);
  });

  it('never lets a failed lookup take the other servers down', async () => {
    const failing = connections({ tools: () => Promise.reject(new BackendSessionExpiredError()) });
    expect(await failing.manager.pluginConfig()).toEqual({ servers: [], errors: [] });
  });

  it('lists one server per connected platform and reuses the answer for a short time', async () => {
    const { manager, fetchTools, tick } = connections();
    expect((await manager.pluginConfig()).servers.map((server) => server.name)).toEqual([
      'clawai-github',
    ]);
    await manager.pluginConfig();
    expect(fetchTools).toHaveBeenCalledTimes(1);
    tick(31_000);
    await manager.pluginConfig();
    expect(fetchTools).toHaveBeenCalledTimes(2);
    manager.refresh();
    await manager.pluginConfig();
    expect(fetchTools).toHaveBeenCalledTimes(3);
  });

  it('keeps a plugin that already holds the name', async () => {
    const { manager } = connections();
    const plugin: McpServerConfig = {
      name: 'clawai-github',
      origin: 'plugin',
      transport: 'http',
      url: 'https://plugin.test/mcp',
      headers: {},
    };
    const merged = await manager.mergedPluginConfig(() =>
      Promise.resolve({ servers: [plugin], errors: [] }),
    )();
    expect(
      merged.servers.map((server) => (server.transport === 'http' ? server.url : server.command)),
    ).toEqual(['https://plugin.test/mcp']);
  });

  it('gives a session to its own server and leaves every other server to the normal connection', async () => {
    const { manager } = connections();
    const config = await manager.pluginConfig();
    const [ours] = config.servers;
    if (ours === undefined) throw new Error('fixture');
    const inner = vi.fn(() => Promise.resolve({} as McpSession));
    const connect = manager.wrapConnect(inner);
    expect(await connect(ours)).toBeInstanceOf(ClawAiConnectionSession);
    expect(inner).not.toHaveBeenCalled();
    await connect({ ...ours, origin: 'workspace' });
    await connect({ ...ours, name: 'other', origin: 'user' });
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('opens the page the server named, on the configured site', async () => {
    const { manager } = connections();
    expect(manager.connectionsPage('https://claw.example')).toBe(
      'https://claw.example/plugins/installed',
    );
    await manager.pluginConfig();
    expect(manager.connectionsPage('https://claw.example/')).toBe(
      'https://claw.example/plugins/installed',
    );
  });
});
