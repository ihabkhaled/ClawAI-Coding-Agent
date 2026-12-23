import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeGenericToken } from '../helpers/fake-secrets';

import type { McpHttpServerConfig } from '../../src/core/mcp/mcp.types';

const ui = vi.hoisted(() => ({
  commands: new Map<string, (requested?: unknown) => Promise<void>>(),
  warning: vi.fn(),
  input: vi.fn(),
  pick: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));

vi.mock('vscode', () => ({
  commands: {
    registerCommand: (id: string, run: (requested?: unknown) => Promise<void>) => {
      ui.commands.set(id, run);
      return { dispose: () => undefined };
    },
  },
  window: {
    showWarningMessage: ui.warning,
    showInputBox: ui.input,
    showQuickPick: ui.pick,
    showInformationMessage: ui.info,
    showErrorMessage: ui.error,
  },
  l10n: { t: (message: string, value = '') => message.replace('{0}', value) },
}));

const { registerMcpCredentialCommands } =
  await import('../../src/services/mcp-credential-commands');

const token = fakeGenericToken();
const web: McpHttpServerConfig = {
  name: 'web',
  origin: 'workspace',
  transport: 'http',
  url: 'https://r.test/mcp',
  headers: {},
  credential: { placement: { in: 'bearer' } },
};
const credentials = { set: vi.fn(), delete: vi.fn() };
const servers = vi.fn();

function run(id: string, requested?: unknown): Promise<void> {
  registerMcpCredentialCommands({
    credentials,
    registry: { server: () => Promise.resolve(web), servers },
    describe: () => 'Declared in: this workspace\nAddress: https://r.test/mcp',
  } as never);
  return ui.commands.get(id)?.(requested) ?? Promise.reject(new Error('not registered'));
}

beforeEach(() => {
  for (const mock of [ui.warning, ui.input, ui.pick, ui.info, ui.error]) mock.mockReset();
  credentials.set.mockReset();
  credentials.delete.mockReset();
  ui.pick.mockResolvedValue({ label: 'web' });
  servers.mockResolvedValue({ servers: [{ name: 'web', target: web.url, tokenRequired: true }] });
});

describe('saving an MCP token', () => {
  it('shows where the token goes, then asks in a password box', async () => {
    ui.warning.mockResolvedValue('Enter Token');
    ui.input.mockResolvedValue(token);
    await run('clawAI.saveMcpToken');
    expect(ui.warning.mock.calls[0]?.[1]).toMatchObject({
      modal: true,
      detail: expect.stringContaining('Address: https://r.test/mcp'),
    });
    expect(ui.input.mock.calls[0]?.[0]).toMatchObject({ password: true });
    expect(credentials.set).toHaveBeenCalledWith(web, token);
    expect(JSON.stringify([ui.info.mock.calls, ui.error.mock.calls])).not.toContain(token);
  });

  it('saves nothing when the user backs out of either step', async () => {
    ui.warning.mockResolvedValueOnce(undefined);
    await run('clawAI.saveMcpToken', 'web');
    expect(ui.input).not.toHaveBeenCalled();
    ui.warning.mockResolvedValueOnce('Enter Token');
    ui.input.mockResolvedValueOnce(undefined);
    await run('clawAI.saveMcpToken', 'web');
    expect(credentials.set).not.toHaveBeenCalled();
  });

  it('checks the value while it is typed', async () => {
    ui.warning.mockResolvedValue('Enter Token');
    await run('clawAI.saveMcpToken', 'web');
    const options = ui.input.mock.calls[0]?.[0] as { validateInput: (value: string) => unknown };
    expect(options.validateInput(token)).toBeUndefined();
    expect(options.validateInput('')).toBe('Paste the token.');
    expect(options.validateInput('abc')).toContain('at least 8');
    expect(options.validateInput('a'.repeat(5_000))).toContain('at most 4096');
    expect(options.validateInput('two words here')).toContain('no spaces');
  });

  it('reports a failure, and says so when no server takes a token', async () => {
    ui.warning.mockResolvedValue('Enter Token');
    ui.input.mockResolvedValue(token);
    credentials.set.mockRejectedValue(new Error('storage is locked'));
    await run('clawAI.saveMcpToken', 'web');
    expect(ui.error).toHaveBeenCalledWith('storage is locked');
    servers.mockResolvedValue({ servers: [{ name: 'plain', target: 'x' }] });
    await run('clawAI.saveMcpToken');
    expect(ui.info).toHaveBeenCalledWith('No configured MCP server signs in with a token.');
    expect(ui.pick).not.toHaveBeenCalled();
  });
});

describe('removing an MCP token', () => {
  it('deletes the token of the chosen server only', async () => {
    await run('clawAI.removeMcpToken');
    expect(credentials.delete).toHaveBeenCalledWith(web);
    ui.pick.mockResolvedValue(undefined);
    await run('clawAI.removeMcpToken');
    expect(credentials.delete).toHaveBeenCalledTimes(1);
  });
});
