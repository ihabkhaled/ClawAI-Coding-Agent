import { request as httpRequest } from 'node:http';
import { connect } from 'node:net';

import { describe, expect, it } from 'vitest';

import { LoopbackAuthorizationServer } from '../../src/core/loopback-authorization';

function rawGet(
  uri: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  const url = new URL(uri);
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        headers,
        setHost: false,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('LoopbackAuthorizationServer', () => {
  it('refuses every other Host header and still accepts a correct callback afterwards', async () => {
    const server = await LoopbackAuthorizationServer.open('expected-state', 2_000);
    try {
      const port = new URL(server.callbackUri).port;
      const query = '/auth/callback?code=authorization-code&state=expected-state';
      const base = `http://127.0.0.1:${port}${query}`;
      const wrong = [
        'evil.example',
        `evil.example:${port}`,
        `localhost:${port}`,
        `[::1]:${port}`,
        `127.0.0.1:${String(Number(port) + 1)}`,
        '127.0.0.1',
        `127.0.0.1.:${port}`,
        `127.0.0.1:${port} extra`,
        `127.0.0.1.evil.example:${port}`,
        '',
      ];
      for (const host of wrong) {
        const result = await rawGet(base, { Host: host });
        expect(result.status, `Host "${host}"`).toBe(400);
        expect(result.body).toBe('Bad request');
      }
      // No Host header at all (raw socket, HTTP/1.0).
      const raw = await new Promise<string>((resolve, reject) => {
        const socket = connect(Number(port), '127.0.0.1', () => {
          socket.write(`GET ${query} HTTP/1.0\r\n\r\n`);
        });
        let data = '';
        socket.on('data', (chunk) => {
          data += String(chunk);
        });
        socket.on('end', () => {
          resolve(data);
        });
        socket.on('error', reject);
      });
      expect(raw).toMatch(/^HTTP\/1\.1 400 /u);

      // The refused requests neither consumed the state nor settled the server.
      const completion = server.waitForCallback();
      const accepted = rawGet(base, { Host: `127.0.0.1:${port}` });
      await expect(completion).resolves.toBe('authorization-code');
      server.confirmAuthorization();
      expect((await accepted).status).toBe(200);
    } finally {
      server.dispose();
    }
  });

  it('compares the own Host case-insensitively', async () => {
    const server = await LoopbackAuthorizationServer.open('expected-state', 2_000);
    try {
      const port = new URL(server.callbackUri).port;
      const completion = server.waitForCallback();
      const accepted = rawGet(
        `http://127.0.0.1:${port}/auth/callback?code=c&state=expected-state`,
        {
          Host: `127.0.0.1:${port}`.toUpperCase(),
        },
      );
      await expect(completion).resolves.toBe('c');
      server.confirmAuthorization();
      expect((await accepted).status).toBe(200);
    } finally {
      server.dispose();
    }
  });

  it('accepts one state-bound callback on an ephemeral IPv4 loopback port', async () => {
    const server = await LoopbackAuthorizationServer.open('expected-state', 2_000);
    try {
      expect(server.callbackUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/u);
      const wrong = await fetch(`${server.callbackUri}?code=authorization-code&state=wrong-state`);
      expect(wrong.status).toBe(400);

      const completion = server.waitForCallback();
      const responsePromise = fetch(
        `${server.callbackUri}?code=authorization-code&state=expected-state`,
      );
      await expect(completion).resolves.toBe('authorization-code');
      const earlyResponse = await Promise.race([
        responsePromise.then(() => 'responded'),
        new Promise<string>((resolve) =>
          setTimeout(() => {
            resolve('pending');
          }, 20),
        ),
      ]);
      expect(earlyResponse).toBe('pending');

      server.confirmAuthorization();
      const response = await responsePromise;
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toContain('Connected to ClawAI');
      expect(body).toContain('You can safely close this tab');
      expect(body).toContain('© 2026 ClawAI (claw-ai.co).</bdi> All rights reserved.</a>');
      expect(body).toContain('href="https://claw-ai.co"');
      expect(body).toContain('Your browser kept this tab open');
      expect(body).not.toContain('close automatically');
      expect(body).not.toContain('authorization-code');
      expect(response.headers.get('content-security-policy')).toMatch(/script-src 'nonce-/u);
      expect(response.headers.get('content-security-policy')).not.toContain('unsafe-inline');
    } finally {
      server.dispose();
    }
  });

  it('shows a safe failure page when candidate credentials cannot be verified', async () => {
    const server = await LoopbackAuthorizationServer.open('expected-state', 2_000);
    try {
      const completion = server.waitForCallback();
      const responsePromise = fetch(
        `${server.callbackUri}?code=authorization-code&state=expected-state`,
      );
      await expect(completion).resolves.toBe('authorization-code');

      server.rejectAuthorization();

      const response = await responsePromise;
      expect(response.status).toBe(400);
      expect(await response.text()).toContain('Sign-in was not completed');
    } finally {
      server.dispose();
    }
  });

  it('keeps the iss of the accepted callback, not of a refused one', async () => {
    const server = await LoopbackAuthorizationServer.open('expected-state', 2_000);
    try {
      await fetch(`${server.callbackUri}?code=c&state=wrong&iss=https%3A%2F%2Fevil.test`);
      expect(server.responseIssuer).toBeUndefined();
      const response = fetch(
        `${server.callbackUri}?code=c&state=expected-state&iss=https%3A%2F%2Fauth.test`,
      );
      await server.waitForCallback();
      expect(server.responseIssuer).toBe('https://auth.test');
      server.confirmAuthorization();
      await response;
    } finally {
      server.dispose();
    }
  });

  it('rejects wrong paths and resolves disposal as a cancelled authorization', async () => {
    const server = await LoopbackAuthorizationServer.open('expected-state', 2_000);
    const wrongPath = await fetch(
      `${server.callbackUri.replace('/auth/callback', '/other')}?code=code&state=expected-state`,
    );
    expect(wrongPath.status).toBe(404);

    const completion = server.waitForCallback();
    server.dispose();
    await expect(completion).rejects.toThrow(/cancelled/iu);
  });
});
