import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  describePasswordChange,
  isPasswordChangeRequired,
  passwordChangePageForBackend,
  passwordChangePageUrl,
  passwordChangeRefusal,
} from '../../src/core/password-change';
import { redactJson, redactText } from '../../src/core/redaction';
import { runHeadlessCli } from '../../src/headless/headless-cli';
import { ORCHESTRATE_USAGE } from '../../src/headless/orchestrate-cli.constants';
import { TokenSession } from '../../src/headless/token-session';

const CODE = 'PASSWORD_CHANGE_REQUIRED';
const PAGE = 'https://claw.test/settings/change-password';
const refusalBody = JSON.stringify({
  statusCode: 403,
  message: 'You must change your password before you can continue.',
  code: CODE,
  errorCode: CODE,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('recognising the refusal', () => {
  it.each([{ code: CODE }, { errorCode: CODE }, { code: 'HTTP_ERROR', errorCode: CODE }])(
    'reads %j on a 403',
    (body) => {
      expect(passwordChangeRefusal(403, JSON.stringify(body))).toBe(CODE);
    },
  );

  it.each([
    [401, refusalBody],
    [500, refusalBody],
    [403, '{"code":"FORBIDDEN"}'],
    [403, `{"message":"${CODE}"}`],
    [403, '<html>PASSWORD_CHANGE_REQUIRED</html>'],
    [403, ''],
  ])('ignores HTTP %i %s', (status, body) => {
    expect(passwordChangeRefusal(status, body)).toBeUndefined();
  });

  it('finds it in each client shape and through a wrapper, never in the message', () => {
    expect(isPasswordChangeRequired({ refusalCode: CODE })).toBe(true);
    expect(isPasswordChangeRequired({ metadata: { code: CODE } })).toBe(true);
    expect(isPasswordChangeRequired(new Error('x', { cause: { code: CODE } }))).toBe(true);
    expect(isPasswordChangeRequired(new Error(CODE))).toBe(false);
    expect(isPasswordChangeRequired(undefined)).toBe(false);
  });

  it('ends on an error that is its own cause', () => {
    const loop: { cause?: unknown } = {};
    loop.cause = loop;

    expect(isPasswordChangeRequired(loop)).toBe(false);
  });
});

describe('the page address', () => {
  it('is under the configured web app', () => {
    expect(passwordChangePageUrl('https://claw.test/')).toBe(PAGE);
  });

  it.each([
    'file:///etc/passwd',
    'data:text/html,x',
    'http://evil.example',
    'https://claw.test/?next=x',
    'not an address',
  ])('is refused for %s', (address) => {
    expect(passwordChangePageUrl(address)).toBeUndefined();
  });

  it('is refused for an address that carries a user name', () => {
    const address = new URL('https://claw.test');
    address.username = 'someone';

    expect(passwordChangePageUrl(address.href)).toBeUndefined();
  });

  it('is taken from a hosted API address and never guessed for a local port', () => {
    expect(passwordChangePageForBackend('https://claw.test/api/v1')).toBe(PAGE);
    expect(passwordChangePageForBackend('http://localhost:4000')).toBeUndefined();
    expect(describePasswordChange('http://localhost:4000')).toContain('in the ClawAI web app');
  });

  it('survives redaction, so the person can read it', () => {
    const sentence = describePasswordChange('https://claw.test');

    expect(sentence).toContain(PAGE);
    expect(redactText(sentence)).toBe(sentence);
  });
});

/** A server where signing in works and everything after it is refused. */
function flaggedServer(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = new URL(url).pathname;
      if (path.endsWith('/auth/login')) {
        return Promise.resolve(Response.json({ tokens: { accessToken: 'bootstrap' } }));
      }
      if (path.endsWith('/authorize/init')) {
        return Promise.resolve(Response.json({ requestId: 'request-1' }));
      }
      if (path.endsWith('/auth/logout')) {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(new Response(refusalBody, { status: 403 }));
    }),
  );
}

async function cli(
  argv: readonly string[],
  environment: Record<string, string>,
): Promise<{ code: number; text: string }> {
  let text = '';
  const write = (chunk: string): void => {
    text += chunk;
  };
  const code = await runHeadlessCli(
    argv,
    { ...environment, CLAW_BACKEND_URL: 'https://claw.test/api/v1' },
    { stdout: write, stderr: write },
    { cwd: process.cwd() },
  );
  return { code, text };
}

describe('the CLI', () => {
  const token = { CLAW_TOKEN: 'static' };
  const login = { CLAW_EMAIL: 'person@claw.test', CLAW_PASSWORD: 'not-a-real-password' };

  it.each<[string, string[], Record<string, string>]>([
    ['a run with a token', ['-p', 'hello'], token],
    ['a run that signs in', ['-p', 'hello'], login],
    ['--list-models', ['--list-models'], token],
    ['--usage', ['--usage'], token],
  ])('prints the address and exits 6 for %s', async (_label, argv, environment) => {
    flaggedServer();

    const run = await cli(argv, environment);

    expect(run.code).toBe(6);
    expect(run.text).toContain(PAGE);
    expect(run.text).not.toContain('not-a-real-password');
  });

  it('still exits 3 for a refused credential', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"code":"UNAUTHORIZED"}', { status: 401 }))),
    );

    expect((await cli(['--list-models'], token)).code).toBe(3);
  });

  it('names the code in the orchestrate help', () => {
    expect(ORCHESTRATE_USAGE).toContain('6 password change required');
  });
});

describe('a token refresh that is refused', () => {
  it('keeps the reason, leaks no token and does not ask again', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(refusalBody, { status: 403 })),
    );
    const session = new TokenSession({
      baseUrl: 'https://claw.test',
      tokens: { accessToken: 'SENTINEL-a', refreshToken: 'SENTINEL-r' },
      fetch: fetcher,
      retry: { maxAttempts: 1 },
    });

    const error = await session
      .renewAfterRejection('SENTINEL-a')
      .catch((thrown: unknown) => thrown);

    expect(isPasswordChangeRequired(error)).toBe(true);
    expect((error as Error).message).not.toContain('SENTINEL');
    await expect(session.rotate()).rejects.toBe(error);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('a private key cut off before its end line', () => {
  const header = ['-----BEGIN RSA', 'PRIVATE KEY-----'].join(' ');

  it('is hidden to the end of the text', () => {
    expect(redactText(`log\n${header}\nAAAA\nBBBB`)).toBe('log\n[REDACTED]');
  });

  it('leaves JSON output that still parses, with the other fields intact', () => {
    const line = redactJson({ first: `x ${header}\nAAAA`, second: 'kept' });

    expect(JSON.parse(line)).toEqual({ first: 'x [REDACTED]', second: 'kept' });
  });
});
