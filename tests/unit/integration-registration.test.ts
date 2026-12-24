import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  commands: new Map<string, () => unknown>(),
  manageRoutines: vi.fn(),
  postReviewComment: vi.fn(),
  configureSlack: vi.fn(),
  setTelemetryHeaders: vi.fn(),
}));

vi.mock('vscode', () => ({
  commands: {
    registerCommand: vi.fn((id: string, handler: () => unknown) => {
      h.commands.set(id, handler);
      return { dispose: vi.fn(), id };
    }),
  },
}));
vi.mock('../../src/services/routine-commands', () => ({ manageRoutines: h.manageRoutines }));
vi.mock('../../src/services/review-comment-command', () => ({
  postReviewComment: h.postReviewComment,
}));
vi.mock('../../src/services/slack-settings-command', () => ({
  configureSlackNotifications: h.configureSlack,
}));
vi.mock('../../src/services/telemetry-headers-command', () => ({
  setTelemetryHeaders: h.setTelemetryHeaders,
}));
vi.mock('../../src/services/slack-notifier', () => ({
  SlackNotifier: class {
    constructor(
      readonly state: unknown,
      readonly options: unknown,
    ) {}
    dispose = vi.fn();
  },
}));
vi.mock('../../src/services/telemetry-header-store', () => ({
  TelemetryHeaderStore: class {
    constructor(readonly secrets: unknown) {}
  },
}));

const { registerIntegrations } = await import('../../src/services/integration-registration');

describe('registerIntegrations', () => {
  const secrets = { id: 'secrets' };
  const subscriptions: { id?: string }[] = [];
  const state = { snapshot: { connected: false } };
  const backendValue = { integrationRequest: 'req-1' };
  const backend = vi.fn(() => backendValue);
  const warn = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    h.commands.clear();
    subscriptions.length = 0;
    state.snapshot.connected = false;
    backendValue.integrationRequest = 'req-1';
    registerIntegrations(
      { secrets, subscriptions } as never,
      state as never,
      backend as never,
      warn,
    );
  });

  it('registers exactly the four commands and a notifier', () => {
    expect([...h.commands.keys()]).toEqual([
      'clawAI.manageRoutines',
      'clawAI.postReviewComment',
      'clawAI.configureSlackNotifications',
      'clawAI.setTelemetryHeaders',
    ]);
    expect(subscriptions).toHaveLength(5);
    expect(subscriptions[0]).toHaveProperty('options', { secrets, warn });
  });

  it('reads the backend and connection lazily, at call time', () => {
    expect(backend).not.toHaveBeenCalled();
    h.commands.get('clawAI.manageRoutines')?.();
    const deps = h.manageRoutines.mock.calls[0]?.[0] as {
      request: () => unknown;
      connected: () => boolean;
    };
    backendValue.integrationRequest = 'req-2';
    state.snapshot.connected = true;
    expect(deps.request()).toBe('req-2');
    expect(deps.connected()).toBe(true);
    state.snapshot.connected = false;
    expect(deps.connected()).toBe(false);
  });

  it('postReviewComment gets the same kind of deps', () => {
    h.commands.get('clawAI.postReviewComment')?.();
    const deps = h.postReviewComment.mock.calls[0]?.[0] as { request: () => unknown };
    expect(h.manageRoutines).not.toHaveBeenCalled();
    expect(deps.request()).toBe('req-1');
  });

  it('Slack gets the secrets and the notifier that was pushed', () => {
    h.commands.get('clawAI.configureSlackNotifications')?.();
    expect(h.configureSlack).toHaveBeenCalledWith({ secrets, notifier: subscriptions[0] });
  });

  it('telemetry headers get a store over the secrets', () => {
    h.commands.get('clawAI.setTelemetryHeaders')?.();
    const store = h.setTelemetryHeaders.mock.calls[0]?.[0] as { secrets: unknown };
    expect(store.secrets).toBe(secrets);
  });
});
