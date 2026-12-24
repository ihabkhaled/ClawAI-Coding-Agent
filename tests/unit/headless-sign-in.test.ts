import { afterEach, describe, expect, it, vi } from 'vitest';

import { HeadlessTransport } from '../../src/headless/headless-transport';
import { RuntimeHttpError } from '../../src/headless/runtime-http-error';
import { RuntimeRateLimitedError } from '../../src/headless/runtime-rate-limited-error';
import { createAgent } from '../../src/sdk/create-agent';
import { adoptRefreshableSession } from '../../src/sdk/session-credentials';
import { COMPLETED } from '../helpers/scripted-runs';

const BASE = 'https://claw.test/api/v1';

interface Seen {
  readonly path: string;
  readonly body: Record<string, unknown> | undefined;
  readonly auth: string | null;
}

interface ServerOptions {
  /** The client kinds this server's login accepts; `undefined` also accepts none at all. */
  readonly acceptedKinds?: readonly string[] | 'strict-without-kind';
  readonly exchangeStatus?: number;
  readonly logoutStatus?: number;
}

function server(options: ServerOptions = {}) {
  const seen: Seen[] = [];
  const accepted = options.acceptedKinds ?? ['WEB', 'VSCODE', 'CLI'];
  let logins = 0;
  const json = (value: unknown, status = 200): Response =>
    new Response(JSON.stringify(value), { status });
  const login = (body: Record<string, unknown>): Response => {
    const kind = body.clientKind;
    const rejected =
      accepted === 'strict-without-kind'
        ? kind !== undefined
        : typeof kind === 'string' && !accepted.includes(kind);
    if (rejected) {
      return json(
        {
          statusCode: 400,
          message: 'Validation failed',
          code: 'VALIDATION_FAILED',
          errors: { clientKind: ['Invalid enum value'] },
        },
        400,
      );
    }
    logins += 1;
    return json({ tokens: { accessToken: `bootstrap-${String(logins)}` } });
  };
  const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname.replace('/api/v1', '');
    const body =
      typeof init.body === 'string'
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;
    const headers = new Headers(init.headers);
    seen.push({ path, body, auth: headers.get('authorization') });
    await Promise.resolve();
    if (path === '/auth/login') return login(body ?? {});
    if (path === '/auth/vscode/authorize/init') return json({ requestId: 'request-1' });
    if (path === '/auth/vscode/authorize/approve') {
      return json({ redirectUri: 'vscode://x/auth/callback?code=code-1&state=s' });
    }
    if (path === '/auth/vscode/authorize/exchange') {
      return options.exchangeStatus === undefined
        ? json({ tokens: { accessToken: 'agent-access', refreshToken: 'agent-refresh' } })
        : json({ message: 'no' }, options.exchangeStatus);
    }
    if (path === '/auth/logout') {
      return new Response(null, { status: options.logoutStatus ?? 204 });
    }
    return json({}, 404);
  });
  vi.stubGlobal('fetch', fetcher);
  const calls = (path: string): Seen[] => seen.filter((entry) => entry.path === path);
  return { seen, calls };
}

const credentials = (): { email: string; password: string } => ({
  email: 'person@claw.test',
  password: 'not-a-real-password',
});

const noWait = { sleep: () => Promise.resolve(), maxAttempts: 2 };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the CLI sign-in', () => {
  it('labels the sign-in CLI, exchanges, then ends the bootstrap session', async () => {
    const { seen, calls } = server();

    const token = await new HeadlessTransport(BASE, noWait).signIn(credentials());

    expect(token).toBe('agent-access');
    expect(seen.map((entry) => entry.path)).toEqual([
      '/auth/login',
      '/auth/vscode/authorize/init',
      '/auth/vscode/authorize/approve',
      '/auth/vscode/authorize/exchange',
      '/auth/logout',
    ]);
    expect(calls('/auth/login')[0]?.body).toMatchObject({
      clientKind: 'CLI',
      clientName: 'ClawAI headless runner',
    });
    expect(calls('/auth/logout')[0]?.auth).toBe('Bearer bootstrap-1');
    expect(calls('/auth/logout')[0]?.body).toBeUndefined();
  });

  it('falls back to VSCODE on a server that does not know CLI, and never to WEB', async () => {
    const { calls } = server({ acceptedKinds: ['WEB', 'VSCODE'] });

    await new HeadlessTransport(BASE, noWait).signIn(credentials());

    expect(calls('/auth/login').map((entry) => entry.body?.clientKind)).toEqual(['CLI', 'VSCODE']);
    expect(calls('/auth/logout')).toHaveLength(1);
  });

  it('sends no label to a server whose login takes none', async () => {
    const { calls } = server({ acceptedKinds: 'strict-without-kind' });

    await new HeadlessTransport(BASE, noWait).signIn(credentials());

    const bodies = calls('/auth/login').map((entry) => entry.body ?? {});
    expect(bodies).toHaveLength(3);
    expect(bodies[2]).toEqual(credentials());
  });

  it('does not retry a wrong password under another label', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(new Response('{"code":"INVALID_CREDENTIALS"}', { status: 401 })),
    );
    vi.stubGlobal('fetch', fetcher);

    await expect(new HeadlessTransport(BASE, noWait).signIn(credentials())).rejects.toBeInstanceOf(
      RuntimeHttpError,
    );

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('ends the bootstrap session even when the exchange fails', async () => {
    const { calls } = server({ exchangeStatus: 401 });

    await expect(new HeadlessTransport(BASE, noWait).signIn(credentials())).rejects.toBeInstanceOf(
      RuntimeHttpError,
    );

    expect(calls('/auth/logout')).toHaveLength(1);
  });

  it('keeps the run when ending the bootstrap session fails, asking once', async () => {
    const { calls } = server({ logoutStatus: 503 });

    await expect(new HeadlessTransport(BASE, noWait).signIn(credentials())).resolves.toBe(
      'agent-access',
    );

    expect(calls('/auth/logout')).toHaveLength(1);
  });

  it('signs in once for one credential, however many transports ask', async () => {
    const { calls } = server();
    const shared = credentials();

    const tokens = await Promise.all([
      new HeadlessTransport(BASE, noWait).signIn(shared),
      new HeadlessTransport(BASE, noWait).signIn(shared),
    ]);
    await new HeadlessTransport(BASE, noWait).signIn(shared);

    expect(tokens).toEqual(['agent-access', 'agent-access']);
    expect(calls('/auth/login')).toHaveLength(1);
    expect(calls('/auth/vscode/authorize/exchange')).toHaveLength(1);
  });

  it('keeps accounts and servers apart, and forgets a sign-in that failed', async () => {
    const { calls } = server();
    await new HeadlessTransport(BASE, noWait).signIn(credentials());
    await new HeadlessTransport(BASE, noWait).signIn(credentials());
    expect(calls('/auth/login')).toHaveLength(2);

    const failing = server({ exchangeStatus: 500 });
    const shared = credentials();
    const transport = new HeadlessTransport(BASE, { ...noWait, maxAttempts: 1 });
    await expect(transport.signIn(shared)).rejects.toThrow();
    await expect(transport.signIn(shared)).rejects.toThrow();
    expect(failing.calls('/auth/login')).toHaveLength(2);
  });

  it('signs in once for every run of an agent, continuations included', async () => {
    const { calls } = server();
    const shared = credentials();
    const transportFor = (): HeadlessTransport => {
      const transport = new HeadlessTransport(BASE, noWait);
      transport.createThread = () => Promise.resolve('thread-1');
      transport.startRun = () => Promise.resolve({ runId: 'run-1', generation: 'g' });
      transport.setThreadMemory = () => Promise.resolve();
      transport.events = async function* stream() {
        yield await Promise.resolve(COMPLETED);
      };
      return transport;
    };
    // One agent, two runs, each with its own transport as the SDK builds them.
    await createAgent({
      auth: shared,
      workspaceRoot: process.cwd(),
      transport: transportFor(),
    }).run('one');
    await createAgent({
      auth: shared,
      workspaceRoot: process.cwd(),
      transport: transportFor(),
    }).run('two');

    expect(calls('/auth/login')).toHaveLength(1);
  });

  it('shares one rotating session for a refresh token, so it is never replayed', async () => {
    const auth = { token: 'access', refreshToken: 'refresh-1' };
    const first = new HeadlessTransport(BASE, noWait);
    const second = new HeadlessTransport(BASE, noWait);
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return Promise.resolve(
          new Response(
            JSON.stringify({ tokens: { accessToken: 'access-2', refreshToken: 'refresh-2' } }),
          ),
        );
      }),
    );

    adoptRefreshableSession(first, auth);
    adoptRefreshableSession(second, auth);
    await first.renewSession('access');
    await second.renewSession('access');

    expect(bodies).toEqual([{ refreshToken: 'refresh-1' }]);
    expect(second.currentToken()).toBe('access-2');
  });
});

describe('the headless heartbeat request', () => {
  it('is one empty POST with the live token, not retried', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) => {
        seen.push({ url, init });
        return Promise.resolve(new Response(null, { status: 503 }));
      }),
    );
    const transport = new HeadlessTransport(BASE, noWait);

    await expect(
      transport.heartbeat('access', new AbortController().signal),
    ).rejects.toBeInstanceOf(RuntimeHttpError);

    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`${BASE}/users/me/heartbeat`);
    expect(seen[0]?.init.method).toBe('POST');
    expect(seen[0]?.init.body).toBeUndefined();
    expect(new Headers(seen[0]?.init.headers).get('authorization')).toBe('Bearer access');
  });
});

describe('the CLI sign-in under rate limits', () => {
  /** A login that answers `limited` times with 429, then lets the whole flow through. */
  function limitedLogin(limited: number, retryAfter?: string) {
    let logins = 0;
    const json = (value: unknown, status = 200, headers: Record<string, string> = {}): Response =>
      new Response(JSON.stringify(value), { status, headers });
    const fetcher = vi.fn((url: string) => {
      const path = new URL(url).pathname.replace('/api/v1', '');
      if (path === '/auth/login') {
        logins += 1;
        if (logins <= limited) {
          return Promise.resolve(
            json(
              { message: 'slow down' },
              429,
              retryAfter === undefined ? {} : { 'retry-after': retryAfter },
            ),
          );
        }
        return Promise.resolve(json({ tokens: { accessToken: 'bootstrap' } }));
      }
      if (path === '/auth/vscode/authorize/init') return Promise.resolve(json({ requestId: 'r' }));
      if (path === '/auth/vscode/authorize/approve') {
        return Promise.resolve(json({ redirectUri: 'vscode://x/auth/callback?code=c&state=s' }));
      }
      if (path === '/auth/vscode/authorize/exchange') {
        return Promise.resolve(
          json({ tokens: { accessToken: 'agent-access', refreshToken: 'r' } }),
        );
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    vi.stubGlobal('fetch', fetcher);
    return { logins: () => logins };
  }

  function waits() {
    const slept: number[] = [];
    return {
      slept,
      retry: {
        sleep: (ms: number) => {
          slept.push(ms);
          return Promise.resolve();
        },
        random: () => 0.5,
      },
    };
  }

  it('waits the Retry-After the server names, then signs in', async () => {
    const login = limitedLogin(2, '7');
    const { slept, retry } = waits();

    await expect(new HeadlessTransport(BASE, retry).signIn(credentials())).resolves.toBe(
      'agent-access',
    );

    expect(slept).toEqual([7000, 7000]);
    expect(login.logins()).toBe(3);
  });

  it('grows the wait without a Retry-After and gives up after four 429s in a row', async () => {
    const login = limitedLogin(99);
    const { slept, retry } = waits();

    await expect(new HeadlessTransport(BASE, retry).signIn(credentials())).rejects.toBeInstanceOf(
      RuntimeRateLimitedError,
    );

    expect(login.logins()).toBe(4);
    expect(slept).toEqual([1000, 2000, 4000]);
  });

  it('never waits longer than the cap for a huge Retry-After', async () => {
    limitedLogin(1, '3600');
    const { slept, retry } = waits();

    await new HeadlessTransport(BASE, retry).signIn(credentials());

    expect(slept).toEqual([30_000]);
  });

  it.each([401, 403])('stops at once on %i, with no wait and no second try', async (status) => {
    const fetcher = vi.fn(() =>
      Promise.resolve(new Response('{"code":"INVALID_CREDENTIALS"}', { status })),
    );
    vi.stubGlobal('fetch', fetcher);
    const { slept, retry } = waits();

    await expect(new HeadlessTransport(BASE, retry).signIn(credentials())).rejects.toBeInstanceOf(
      RuntimeHttpError,
    );

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(slept).toEqual([]);
  });
});
