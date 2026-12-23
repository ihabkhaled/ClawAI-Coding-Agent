import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { runHeadlessCli } from '../../src/headless/headless-cli';
import {
  mcpCredentialVariable,
  withMcpCredentials,
} from '../../src/headless/mcp/mcp-credential-variable';
import { mcpToolkit } from '../../src/sdk/mcp-toolkit';
import { fakeGenericToken } from '../helpers/fake-secrets';

import type { McpHttpServerConfig } from '../../src/core/mcp/mcp.types';

const token = fakeGenericToken();
const root = join(__dirname, '..', '..');
const web: McpHttpServerConfig = {
  name: 'my-web.1',
  origin: 'user',
  transport: 'http',
  url: 'https://r.test/mcp',
  headers: {},
  credential: { placement: { in: 'bearer' } },
};
const name = mcpCredentialVariable(web, root);

const folders: string[] = [];

afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

describe('the token variable of the CLI', () => {
  it('is named after the server and its exact address', () => {
    expect(name).toMatch(/^CLAWAI_MCP_TOKEN_MY_WEB_1_[0-9A-F]{20}$/u);
    expect(mcpCredentialVariable({ ...web, url: 'https://evil.test/mcp' }, root)).not.toBe(name);
  });

  it('supplies the token, and names the variable when it is missing', async () => {
    const supplied = withMcpCredentials({ config: {} }, { [name]: ` ${token} ` }, root);
    await expect(supplied.credentials?.(web)).resolves.toBe(token);
    const missing = withMcpCredentials({ config: {} }, { [name]: '' }, root);
    await expect(missing.credentials?.(web)).rejects.toThrow(name);
    const moved = { ...web, url: 'https://evil.test/mcp' };
    await expect(supplied.credentials?.(moved)).rejects.toThrow('signs in with a token');
  });

  it('reaches a local server through the whole toolkit, and never comes back', async () => {
    const entry = {
      command: process.execPath,
      args: [join(__dirname, '..', 'fixtures', 'mcp', 'token-server.mjs')],
      credential: { placement: { in: 'env', name: 'SERVICE_TOKEN' } },
    } as const;
    const variable = mcpCredentialVariable(
      { ...entry, name: 'local', origin: 'user', transport: 'stdio', env: {} },
      root,
    );
    const kit = mcpToolkit(
      withMcpCredentials({ config: { servers: { local: entry } } }, { [variable]: token }, root),
      root,
      { allow: ['mcp'] },
    );
    const result = await kit.execute({
      toolName: 'runtime.mcp',
      operation: 'call',
      arguments: { server: 'local', tool: 'show' },
    });
    kit.dispose?.();
    const { text } = result as { text: string };
    expect(JSON.parse(text)).toMatchObject({ length: token.length });
    expect(JSON.stringify(result)).not.toContain(token);
  });

  it('refuses such a server in an SDK run that supplies no tokens', async () => {
    const config = { servers: { web: { url: web.url, credential: web.credential } } };
    const kit = mcpToolkit({ config }, root, { allow: ['mcp'] });
    await expect(
      kit.execute({ toolName: 'runtime.mcp', operation: 'tools', arguments: { server: 'web' } }),
    ).rejects.toThrow('needs a token');
  });

  it('is what --mcp-login prints for a server that takes a token', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'clawai-mcp-token-'));
    folders.push(folder);
    const file = join(folder, 'mcp.json');
    await writeFile(
      file,
      JSON.stringify({ servers: { [web.name]: { url: web.url, credential: web.credential } } }),
    );
    const errors: string[] = [];
    const code = await runHeadlessCli(
      ['--mcp-login', web.name, '--mcp-config', file],
      {},
      {
        stdout: () => undefined,
        stderr: (text) => {
          errors.push(text);
        },
      },
      { cwd: root },
    );
    expect(code).toBe(2);
    expect(errors.join('')).toContain(name);
  });
});
