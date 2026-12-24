import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  settings: new Map<string, unknown>(),
  info: vi.fn(),
  openExternal: vi.fn(),
  parse: vi.fn((value: string, strict?: boolean) => ({ parsed: value, strict })),
}));

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1 },
  l10n: { t: (message: string) => message },
  Uri: { parse: editor.parse },
  env: { openExternal: editor.openExternal },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: () => undefined };
    },
  },
  window: { showInformationMessage: editor.info },
  workspace: {
    getConfiguration: () => ({
      update: async (key: string, value: unknown, target: number) => {
        editor.settings.set(key, { value, target });
      },
    }),
  },
}));

import { registerClawAiConnectionCommands } from '../../src/services/clawai-connections-vscode';

function start(...args: [] | [string | undefined]) {
  const frontendUrl = args.length === 0 ? 'https://claw.example' : args[0];
  const connections = {
    refresh: vi.fn(),
    connectionsPage: vi.fn((base: string) => `${base}/plugins/installed`),
  };
  const disposables = registerClawAiConnectionCommands(
    connections as never,
    {
      configuration: { read: () => ({ frontendUrl }) },
    } as never,
  );
  return { connections, disposables };
}

const run = async (id: string): Promise<void> => editor.commands.get(id)?.();

beforeEach(() => {
  editor.commands.clear();
  editor.settings.clear();
  editor.info.mockReset();
  editor.openExternal.mockReset();
  editor.parse.mockClear();
});

describe("command 'clawAI.connections.open'", () => {
  it('opens the connections page of the configured site, after dropping the cached list', async () => {
    const { connections } = start('https://claw.example');
    await run('clawAI.connections.open');
    expect(connections.refresh).toHaveBeenCalledOnce();
    expect(connections.connectionsPage).toHaveBeenCalledWith('https://claw.example');
    expect(editor.parse).toHaveBeenCalledWith('https://claw.example/plugins/installed', true);
    expect(editor.openExternal).toHaveBeenCalledWith({
      parsed: 'https://claw.example/plugins/installed',
      strict: true,
    });
  });

  it.each([undefined, ''])('opens nothing when the site address is %j', async (frontendUrl) => {
    const { connections } = start(frontendUrl);
    await run('clawAI.connections.open');
    expect(editor.openExternal).not.toHaveBeenCalled();
    expect(connections.refresh).not.toHaveBeenCalled();
  });

  it('opens nothing when the page address is not a valid link', async () => {
    const { connections } = start();
    connections.connectionsPage.mockReturnValue('not a link');
    editor.parse.mockImplementationOnce(() => {
      throw new Error('bad uri');
    });
    await expect(run('clawAI.connections.open')).rejects.toThrow('bad uri');
    expect(editor.openExternal).not.toHaveBeenCalled();
  });
});

describe("command 'clawAI.connections.use'", () => {
  it('asks in a modal that says every call still asks first', async () => {
    start();
    editor.info.mockResolvedValue(undefined);
    await run('clawAI.connections.use');
    const [message, options, button] = editor.info.mock.calls[0] ?? [];
    expect(message).toContain('Every call still asks you first');
    expect(message).toContain('No platform token is stored on this computer');
    expect(options).toEqual({ modal: true });
    expect(button).toBe('Use my ClawAI connections');
  });

  it('switches the user setting on for the user, and refreshes, only after consent', async () => {
    const { connections } = start();
    editor.info.mockResolvedValue('Use my ClawAI connections');
    await run('clawAI.connections.use');
    expect(editor.settings.get('connections.useClawAiAccount')).toEqual({ value: true, target: 1 });
    expect(connections.refresh).toHaveBeenCalledOnce();
  });

  it('changes nothing when the question is closed', async () => {
    const { connections } = start();
    editor.info.mockResolvedValue(undefined);
    await run('clawAI.connections.use');
    expect(editor.settings.size).toBe(0);
    expect(connections.refresh).not.toHaveBeenCalled();
  });

  it('changes nothing for any other answer', async () => {
    const { connections } = start();
    editor.info.mockResolvedValue('Cancel');
    await run('clawAI.connections.use');
    expect(editor.settings.size).toBe(0);
    expect(connections.refresh).not.toHaveBeenCalled();
  });
});
