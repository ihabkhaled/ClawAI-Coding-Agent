import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  commands: new Map<string, () => unknown>(),
  terminals: [] as unknown[],
  showInformationMessage: vi.fn(),
  latest: vi.fn(),
  capturePage: vi.fn(),
  acceptsImages: vi.fn(),
  attachBrowserState: vi.fn(),
  attachTerminalOutput: vi.fn(),
}));

vi.mock('vscode', () => ({
  commands: {
    registerCommand: vi.fn((id: string, handler: () => unknown) => {
      h.commands.set(id, handler);
      return { dispose: vi.fn(), id };
    }),
  },
  l10n: { t: (text: string) => text },
  window: {
    get terminals() {
      return h.terminals;
    },
    showInformationMessage: h.showInformationMessage,
  },
}));
vi.mock('../../src/core/model-vision', () => ({ selectedModelAcceptsImages: h.acceptsImages }));
vi.mock('../../src/infrastructure/browser-live-pages.constants', () => ({
  BROWSER_LIVE_PAGES: { latest: h.latest },
}));
vi.mock('../../src/infrastructure/playwright-browser-state-capture', () => ({
  capturePlaywrightPage: h.capturePage,
}));
vi.mock('../../src/services/attach-browser-command', () => ({
  attachBrowserState: h.attachBrowserState,
}));
vi.mock('../../src/services/attach-terminal-command', () => ({
  attachTerminalOutput: h.attachTerminalOutput,
}));

const { registerComposerReferenceCommands } =
  await import('../../src/services/composer-reference-commands');
const { registerReopenClosedChatCommand } =
  await import('../../src/services/register-reopen-closed-chat-command');

interface BrowserDeps {
  capture: (screenshot: boolean) => Promise<unknown>;
  acceptsImages: () => boolean;
  insert: (block: string) => Promise<void>;
  attach: (a: unknown) => Promise<void>;
  now: () => Date;
}
interface TerminalDeps {
  terminals: () => unknown[];
  capture: (t: unknown) => unknown;
  insert: (block: string) => Promise<void>;
}

describe('composer reference commands', () => {
  const composer = { appendToComposer: vi.fn(), attachToComposer: vi.fn() };
  const tracker = { capture: vi.fn() };
  const snapshot = { id: 'snap' };

  beforeEach(() => {
    vi.clearAllMocks();
    h.commands.clear();
    h.terminals = [];
    registerComposerReferenceCommands(() => snapshot as never, composer, tracker as never);
  });

  it('registers both commands', () => {
    expect([...h.commands.keys()]).toEqual([
      'clawAI.attachTerminalOutput',
      'clawAI.attachBrowserState',
    ]);
  });

  it('browser state with no live page captures nothing', async () => {
    h.latest.mockReturnValue(undefined);
    h.commands.get('clawAI.attachBrowserState')?.();
    const deps = h.attachBrowserState.mock.calls[0]?.[0] as BrowserDeps;
    await expect(deps.capture(true)).resolves.toBeUndefined();
    expect(h.capturePage).not.toHaveBeenCalled();
  });

  it('browser state with a page passes includeScreenshot through', async () => {
    const page = { page: 1 };
    h.latest.mockReturnValue(page);
    h.capturePage.mockResolvedValue({ url: 'u' });
    h.commands.get('clawAI.attachBrowserState')?.();
    const deps = h.attachBrowserState.mock.calls[0]?.[0] as BrowserDeps;
    await expect(deps.capture(false)).resolves.toEqual({ url: 'u' });
    expect(h.capturePage).toHaveBeenLastCalledWith(page, false);
    await deps.capture(true);
    expect(h.capturePage).toHaveBeenLastCalledWith(page, true);
  });

  it('acceptsImages reads the snapshot when asked, not before', () => {
    h.acceptsImages.mockReturnValue(true);
    h.commands.get('clawAI.attachBrowserState')?.();
    const deps = h.attachBrowserState.mock.calls[0]?.[0] as BrowserDeps;
    expect(h.acceptsImages).not.toHaveBeenCalled();
    expect(deps.acceptsImages()).toBe(true);
    expect(h.acceptsImages).toHaveBeenCalledWith(snapshot);
  });

  it('browser insert and attach go to the composer, now() is current', async () => {
    h.commands.get('clawAI.attachBrowserState')?.();
    const deps = h.attachBrowserState.mock.calls[0]?.[0] as BrowserDeps;
    await deps.insert('block');
    await deps.attach({ name: 'shot' });
    expect(composer.appendToComposer).toHaveBeenCalledWith('block');
    expect(composer.attachToComposer).toHaveBeenCalledWith({ name: 'shot' });
    expect(Math.abs(deps.now().getTime() - Date.now())).toBeLessThan(5_000);
  });

  it('terminal output lists open terminals, captures one and inserts the block', async () => {
    h.terminals = [{ name: 'bash' }];
    tracker.capture.mockReturnValue({ captured: true });
    h.commands.get('clawAI.attachTerminalOutput')?.();
    const deps = h.attachTerminalOutput.mock.calls[0]?.[0] as TerminalDeps;
    expect(deps.terminals()).toBe(h.terminals);
    expect(deps.capture(h.terminals[0])).toEqual({ captured: true });
    expect(tracker.capture).toHaveBeenCalledWith(h.terminals[0]);
    await deps.insert('terminal block');
    expect(composer.appendToComposer).toHaveBeenCalledWith('terminal block');
  });
});

describe('clawAI.reopenClosedChat', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.commands.clear();
  });

  it('says so when there is no closed chat', async () => {
    const reopenClosedSession = vi.fn().mockResolvedValue(undefined);
    registerReopenClosedChatCommand({ reopenClosedSession });
    await h.commands.get('clawAI.reopenClosedChat')?.();
    expect(reopenClosedSession).toHaveBeenCalledOnce();
    expect(h.showInformationMessage).toHaveBeenCalledWith(
      'No recently closed ClawAI chat to reopen.',
    );
  });

  it('shows nothing when a chat was reopened', async () => {
    const reopenClosedSession = vi.fn().mockResolvedValue('session-1');
    registerReopenClosedChatCommand({ reopenClosedSession });
    await h.commands.get('clawAI.reopenClosedChat')?.();
    expect(h.showInformationMessage).not.toHaveBeenCalled();
  });
});
