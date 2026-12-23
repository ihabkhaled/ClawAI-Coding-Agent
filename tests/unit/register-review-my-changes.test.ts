import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Finding } from '../../src/core/findings';
import type { ReviewMyChangesCommandDependencies } from '../../src/services/register-review-my-changes.types';
import type {
  PreparedReview,
  ReviewMyChangesResult,
} from '../../src/services/review-my-changes-service.types';

const ui = vi.hoisted(() => ({
  handlers: new Map<string, (argument?: unknown) => unknown>(),
  cancel: undefined as (() => void) | undefined,
  executeCommand: vi.fn(() => Promise.resolve()),
  showQuickPick: vi.fn(),
  showInputBox: vi.fn(),
  showWarningMessage: vi.fn(),
  showInformationMessage: vi.fn(),
  showErrorMessage: vi.fn(),
}));

vi.mock('vscode', () => ({
  ProgressLocation: { Notification: 15 },
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d+)\}/gu, (_match, index: string) => String(values[Number(index)])),
  },
  commands: {
    executeCommand: ui.executeCommand,
    registerCommand: (id: string, handler: (argument?: unknown) => unknown) => {
      ui.handlers.set(id, handler);
      return { dispose: vi.fn() };
    },
  },
  window: {
    showQuickPick: ui.showQuickPick,
    showInputBox: ui.showInputBox,
    showWarningMessage: ui.showWarningMessage,
    showInformationMessage: ui.showInformationMessage,
    showErrorMessage: ui.showErrorMessage,
    withProgress: (
      _options: unknown,
      task: (progress: unknown, token: unknown) => Promise<unknown>,
    ) =>
      task(
        {},
        {
          onCancellationRequested: (listener: () => void) => {
            ui.cancel = listener;
            return { dispose: vi.fn() };
          },
        },
      ),
  },
}));

const { registerReviewMyChangesCommands } =
  await import('../../src/services/register-review-my-changes');

const finding: Finding = {
  title: 'Null dereference',
  severity: 'high',
  confidence: 'high',
  path: 'src/auth.ts',
  line: 3,
  detail: 'd',
  remediation: 'r',
};

const prepared: PreparedReview = {
  diff: 'diff',
  baseRef: 'HEAD',
  changedPaths: ['src/auth.ts'],
  dimensions: ['correctness', 'security'],
  guidanceNarrowed: true,
  guidanceIgnoredTokens: [],
  preview: {
    dimensions: ['correctness', 'security'],
    changedFileCount: 1,
    diffChars: 4,
    estimatedMaxTokens: 800,
    estimatedMaxToolCalls: 120,
    withheldFiles: 1,
    truncated: false,
  },
};

const reviewed: ReviewMyChangesResult = {
  baseRef: 'HEAD',
  preview: prepared.preview,
  findings: [finding],
  rejectedOutOfScope: 0,
  rejected: [],
  incomplete: [],
  corroborated: 0,
  guidanceNarrowed: true,
};

function setup(overrides: Partial<ReviewMyChangesCommandDependencies> = {}) {
  const service = {
    prepare: vi.fn<ReviewMyChangesCommandDependencies['service']['prepare']>(() =>
      Promise.resolve(prepared),
    ),
    run: vi.fn<ReviewMyChangesCommandDependencies['service']['run']>(() =>
      Promise.resolve(reviewed),
    ),
    dismiss: vi.fn(),
    sendToFix: vi.fn(() => Promise.resolve()),
    clear: vi.fn(),
  };
  const withdraw = vi.fn();
  registerReviewMyChangesCommands({
    service,
    workspaceTrusted: () => true,
    agentBusy: () => false,
    currentRootKey: () => 'workspace-1',
    currentEpochs: () => ({ account: 1, workspace: 1, target: 1, policy: 1 }),
    newRunId: () => 'review:12345678',
    readReviewGuidance: () => Promise.resolve('focus: security'),
    defaultBaseBranch: () => Promise.resolve('develop'),
    isBranchName: (value) => !value.startsWith('-'),
    modelChoice: () => ({
      label: 'Model A',
      costBand: 'PREMIUM',
      model: { provider: 'GEMINI', model: 'a' },
    }),
    findFinding: (key) => (key === 'known' ? finding : undefined),
    withdraw,
    logError: vi.fn(),
    ...overrides,
  });
  return { service, withdraw };
}

async function invoke(command: string, argument?: unknown): Promise<void> {
  await ui.handlers.get(command)?.(argument);
}

describe('review my changes commands', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ui.handlers.clear();
    ui.cancel = undefined;
    ui.showQuickPick.mockResolvedValue('Uncommitted changes');
    ui.showWarningMessage.mockResolvedValue('Review');
  });

  it('shows the size, model and cost class before any reviewer starts', async () => {
    const { service } = setup();
    ui.showWarningMessage.mockImplementation(() => {
      expect(service.run).not.toHaveBeenCalled();
      return Promise.resolve('Review');
    });
    await invoke('clawAI.reviewMyChanges');

    const options = ui.showWarningMessage.mock.calls[0]?.[1] as { readonly detail: string };
    expect(options.detail).toContain('2 reviewer(s) over 1 changed file(s), up to 800 tokens');
    expect(options.detail).toContain('Model: Model A (Premium cost).');
    expect(options.detail).toContain('REVIEW.md narrowed the focus.');
    expect(options.detail).toContain('1 file(s) are left out');
    expect(service.run.mock.calls[0]?.[1]).toMatchObject({
      model: { provider: 'GEMINI', model: 'a' },
    });
    expect(ui.executeCommand).toHaveBeenCalledWith('workbench.actions.view.problems');
  });

  it('spends nothing when the user declines', async () => {
    const { service } = setup();
    ui.showWarningMessage.mockResolvedValue(undefined);
    await invoke('clawAI.reviewMyChanges');
    expect(service.run).not.toHaveBeenCalled();
  });

  it('does not promise a cost class when the router picks the model', async () => {
    setup({ modelChoice: () => ({ label: 'Automatic routing' }) });
    await invoke('clawAI.reviewMyChanges');
    const options = ui.showWarningMessage.mock.calls[0]?.[1] as { readonly detail: string };
    expect(options.detail).toContain('The cost depends on the model the router picks.');
  });

  it('offers the usual base for a branch review and refuses a name that is an option', async () => {
    const { service } = setup();
    ui.showQuickPick.mockResolvedValue('This branch against its base');
    ui.showInputBox.mockResolvedValue(' develop ');
    await invoke('clawAI.reviewMyChanges');
    const options = ui.showInputBox.mock.calls[0]?.[0] as {
      readonly value: string;
      readonly validateInput: (value: string) => string | undefined;
    };
    expect(options.value).toBe('develop');
    expect(options.validateInput('--output=x')).toBe('That is not a branch name.');
    expect(options.validateInput(' ')).toBe('A base branch is required.');
    expect(options.validateInput('main')).toBeUndefined();
    expect(service.prepare.mock.calls[0]?.[0]).toMatchObject({
      source: 'branch',
      baseBranch: 'develop',
      reviewGuidanceMarkdown: 'focus: security',
    });
  });

  it.each<[Partial<ReviewMyChangesCommandDependencies>, string]>([
    [{ workspaceTrusted: () => false }, 'Reviewing changes needs a trusted workspace.'],
    [{ agentBusy: () => true }, 'Wait for the running agent to finish, then review your changes.'],
    [{ currentRootKey: () => undefined }, 'Open a workspace folder before reviewing changes.'],
  ])('refuses before reading anything (%#)', async (overrides, message) => {
    const { service } = setup(overrides);
    await invoke('clawAI.reviewMyChanges');
    expect(ui.showWarningMessage).toHaveBeenCalledWith(message);
    expect(service.prepare).not.toHaveBeenCalled();
  });

  it('stops the reviewers when the user cancels', async () => {
    const { service } = setup();
    let seen: AbortSignal | undefined;
    service.run.mockImplementation((_prepared, _request, signal) => {
      seen = signal;
      ui.cancel?.();
      return Promise.reject(new Error('aborted'));
    });
    await invoke('clawAI.reviewMyChanges');
    expect(seen?.aborted).toBe(true);
    expect(ui.showInformationMessage).toHaveBeenCalledWith('The review was cancelled.');
    expect(ui.showErrorMessage).not.toHaveBeenCalled();
  });

  it('never calls a review complete when a reviewer did not finish', async () => {
    const { service, withdraw } = setup();
    service.run.mockResolvedValue({
      ...reviewed,
      findings: [],
      rejected: [finding],
      incomplete: [{ taskId: 'review-security', reason: 'no credit' }],
    });
    await invoke('clawAI.reviewMyChanges');
    expect(ui.showWarningMessage).toHaveBeenLastCalledWith(
      expect.stringContaining('1 of 2 reviewers did not finish'),
    );
    expect(withdraw).toHaveBeenCalledWith([finding]);
  });

  it('tells the user why it failed and can be started again', async () => {
    const { service } = setup();
    service.prepare.mockRejectedValueOnce(new Error('not a git repository'));
    await invoke('clawAI.reviewMyChanges');
    expect(ui.showErrorMessage).toHaveBeenCalledOnce();
    await invoke('clawAI.reviewMyChanges');
    expect(service.run).toHaveBeenCalledOnce();
  });

  it('runs one review at a time', async () => {
    const { service } = setup();
    let release: (value: PreparedReview) => void = () => undefined;
    service.prepare.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = invoke('clawAI.reviewMyChanges');
    await vi.waitFor(() => {
      expect(service.prepare).toHaveBeenCalledOnce();
    });
    await invoke('clawAI.reviewMyChanges');
    expect(ui.showInformationMessage).toHaveBeenCalledWith('A review is already running.');
    release(prepared);
    await first;
    expect(service.prepare).toHaveBeenCalledOnce();
  });

  it('dismisses, fixes and clears findings', async () => {
    const { service } = setup();
    await invoke('clawAI.dismissReviewFinding', 'known');
    await invoke('clawAI.fixReviewFinding', 'known');
    await invoke('clawAI.clearReviewFindings');
    expect(service.dismiss).toHaveBeenCalledWith(finding);
    expect(service.sendToFix).toHaveBeenCalledWith(finding);
    expect(service.clear).toHaveBeenCalledOnce();
  });

  it.each(['unknown', 7, { path: '../../outside' }, undefined])(
    'starts no fix run from the argument %j',
    async (argument) => {
      const { service } = setup();
      await invoke('clawAI.fixReviewFinding', argument);
      expect(service.sendToFix).not.toHaveBeenCalled();
    },
  );
});
