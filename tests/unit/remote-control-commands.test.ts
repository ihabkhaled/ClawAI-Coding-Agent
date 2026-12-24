import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = {
    trusted: true,
    folders: [{ uri: { fsPath: '/w' }, name: 'w' }] as unknown[] | undefined,
  };
  return {
    state,
    commands: new Map<string, () => Promise<void>>(),
    showWarningMessage: vi.fn(),
    showErrorMessage: vi.fn(),
    showInformationMessage: vi.fn(),
    showInputBox: vi.fn(),
    showQuickPick: vi.fn(),
    loops: [] as { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[],
    registerSession: vi.fn(),
    registerRunner: vi.fn(),
    runDevicePairing: vi.fn(),
  };
});

vi.mock('vscode', () => ({
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
  commands: {
    registerCommand: vi.fn((id: string, handler: () => Promise<void>) => {
      h.commands.set(id, handler);
      return { dispose: vi.fn() };
    }),
  },
  l10n: {
    t: (text: string, ...args: unknown[]) =>
      text.replace(/\{(\d+)\}/gu, (_m, i) => String(args[Number(i)])),
  },
  window: {
    showWarningMessage: h.showWarningMessage,
    showErrorMessage: h.showErrorMessage,
    showInformationMessage: h.showInformationMessage,
    showInputBox: h.showInputBox,
    showQuickPick: h.showQuickPick,
  },
  workspace: {
    get isTrusted() {
      return h.state.trusted;
    },
    get workspaceFolders() {
      return h.state.folders;
    },
  },
}));
vi.mock('../../src/backend/agent-remote-client', () => ({
  agentRemoteClient: { registerSession: h.registerSession, registerRunner: h.registerRunner },
}));
vi.mock('../../src/backend/backend-error-message', () => ({
  agentOperationErrorMessage: (error: unknown) => `ERR:${(error as Error).message}`,
}));
vi.mock('../../src/backend/device-pairing-client', () => ({ devicePairingClient: {} }));
vi.mock('../../src/infrastructure/runner-command-executor', () => ({
  sandboxedRunnerExecutor: vi.fn(),
}));
vi.mock('../../src/infrastructure/vscode-command-sandbox', () => ({
  VscodeCommandSandbox: vi.fn(),
}));
vi.mock('../../src/services/device-pairing-flow', () => ({ runDevicePairing: h.runDevicePairing }));
vi.mock('../../src/services/pairing-qr-panel', () => ({ showPairingPanel: vi.fn() }));
vi.mock('../../src/services/runner-prompt-executor', () => ({ runnerPromptExecutor: vi.fn() }));
vi.mock('../../src/services/remote-command-loop', () => ({
  RemoteCommandLoop: class {
    start = vi.fn().mockResolvedValue(undefined);
    stop = vi.fn();
    constructor() {
      h.loops.push(this);
    }
  },
}));

const { registerRemoteControlCommands } =
  await import('../../src/services/remote-control-commands');

const backend = {
  remoteRequest: vi.fn(),
  agentKeyRequest: vi.fn(),
  authorizationUrl: vi.fn(() => 'https://b'),
  currentAccessToken: vi.fn(),
};
const registration = { sessionId: 's1', sessionKey: 'k' };

function run(id: string): Promise<void> {
  const handler = h.commands.get(id);
  if (handler === undefined) throw new Error(`not registered: ${id}`);
  return handler();
}

describe('remote control commands', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.commands.clear();
    h.loops.length = 0;
    h.state.trusted = true;
    h.state.folders = [{ uri: { fsPath: '/w' }, name: 'w' }];
    h.registerSession.mockResolvedValue(registration);
    h.registerRunner.mockResolvedValue(registration);
    registerRemoteControlCommands({
      backend: () => backend as never,
      secrets: { store: vi.fn() } as never,
      logger: { info: vi.fn() } as never,
      version: '1.0.0',
    });
  });

  it('registers the four commands', () => {
    expect([...h.commands.keys()].sort()).toEqual([
      'clawAI.pairDevice',
      'clawAI.remoteControl.start',
      'clawAI.remoteControl.stop',
      'clawAI.runner.register',
    ]);
  });

  it('start refuses in an untrusted workspace and registers nothing', async () => {
    h.state.trusted = false;
    await run('clawAI.remoteControl.start');
    expect(h.showWarningMessage).toHaveBeenCalledWith(
      'Open a trusted workspace folder before accepting remote commands.',
    );
    expect(h.registerSession).not.toHaveBeenCalled();
    expect(h.loops).toHaveLength(0);
  });

  it('start refuses when no folder is open', async () => {
    h.state.folders = undefined;
    await run('clawAI.remoteControl.start');
    expect(h.showWarningMessage).toHaveBeenCalledOnce();
    expect(h.registerSession).not.toHaveBeenCalled();
  });

  it('start shows the error and starts no loop when registering fails', async () => {
    h.registerSession.mockRejectedValue(new Error('down'));
    await run('clawAI.remoteControl.start');
    expect(h.showErrorMessage).toHaveBeenCalledWith('ERR:down');
    expect(h.loops).toHaveLength(0);
    expect(h.showInformationMessage).not.toHaveBeenCalled();
  });

  it('start runs one loop and says remote control is on', async () => {
    await run('clawAI.remoteControl.start');
    expect(h.loops).toHaveLength(1);
    expect(h.loops[0]?.start).toHaveBeenCalledOnce();
    expect(h.showInformationMessage).toHaveBeenCalledWith(
      expect.stringContaining('Remote control is on.'),
    );
  });

  it('starting twice stops the first loop', async () => {
    await run('clawAI.remoteControl.start');
    await run('clawAI.remoteControl.start');
    expect(h.loops).toHaveLength(2);
    expect(h.loops[0]?.stop).toHaveBeenCalledOnce();
    expect(h.loops[1]?.stop).not.toHaveBeenCalled();
  });

  it('stop stops the loop and says remote control is off', async () => {
    await run('clawAI.remoteControl.start');
    await run('clawAI.remoteControl.stop');
    expect(h.loops[0]?.stop).toHaveBeenCalledOnce();
    expect(h.showInformationMessage).toHaveBeenLastCalledWith('Remote control is off.');
  });

  it.each([undefined, '', '   '])('runner.register does nothing for name %j', async (name) => {
    h.showInputBox.mockResolvedValueOnce(name);
    await run('clawAI.runner.register');
    expect(h.showInputBox).toHaveBeenCalledOnce();
    expect(h.registerRunner).not.toHaveBeenCalled();
  });

  it('runner.register does nothing when the labels box is cancelled', async () => {
    h.showInputBox.mockResolvedValueOnce('box').mockResolvedValueOnce(undefined);
    await run('clawAI.runner.register');
    expect(h.showQuickPick).not.toHaveBeenCalled();
    expect(h.registerRunner).not.toHaveBeenCalled();
  });

  it('runner.register does nothing when the policy picker is cancelled', async () => {
    h.showInputBox.mockResolvedValueOnce('box').mockResolvedValueOnce('a');
    h.showQuickPick.mockResolvedValueOnce(undefined);
    await run('clawAI.runner.register');
    expect(h.registerRunner).not.toHaveBeenCalled();
    expect(h.loops).toHaveLength(0);
  });

  it('runner.register trims the name, cleans labels and shows the runner message', async () => {
    h.showInputBox
      .mockResolvedValueOnce('  my box ')
      .mockResolvedValueOnce(' GPU , gpu,bad label!, ci ,');
    h.showQuickPick.mockResolvedValueOnce({ policy: 'AUTO_APPROVE_READ_ONLY' });
    await run('clawAI.runner.register');
    expect(h.registerRunner).toHaveBeenCalledWith(
      backend.remoteRequest,
      expect.objectContaining({ agentVersion: '1.0.0' }),
      { name: 'my box', labels: ['gpu', 'ci'], approvalPolicy: 'AUTO_APPROVE_READ_ONLY' },
    );
    expect(h.loops).toHaveLength(1);
    expect(h.showInformationMessage).toHaveBeenCalledWith(
      'This machine is registered as runner my box and is waiting for jobs.',
    );
  });

  it.each([
    ['approved', 'This editor is paired.'],
    ['denied', 'Pairing was denied.'],
    ['expired', 'Pairing expired. Run the command again.'],
    ['cancelled', 'Pairing expired. Run the command again.'],
    ['failed', 'Pairing failed. Check the ClawAI output and try again.'],
  ])('pairDevice shows the message for %s', async (outcome, message) => {
    h.runDevicePairing.mockResolvedValueOnce(outcome);
    await run('clawAI.pairDevice');
    expect(h.showInformationMessage).toHaveBeenCalledWith(message);
  });
});
