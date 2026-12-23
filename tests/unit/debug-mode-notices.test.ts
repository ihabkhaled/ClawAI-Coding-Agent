import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  info: vi.fn(),
  warning: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  window: {
    showInformationMessage: mocks.info,
    showWarningMessage: mocks.warning,
    showQuickPick: vi.fn(),
    showTextDocument: vi.fn(),
  },
}));

import {
  announceDebugNotice,
  debugActions,
  debugStatusText,
} from '../../src/services/debug-mode-notices';

import type { DebugModeView } from '../../src/services/debug-mode.types';

const view: DebugModeView = {
  phase: 'leftovers',
  tag: 'CLAW_DEBUG_0123456789ab',
  files: [],
  lineCount: 3,
  removableCount: 2,
  canContinue: true,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('debugActions', () => {
  it('offers only Stop while the agent works and nothing while cleaning', () => {
    expect(debugActions({ ...view, phase: 'running' })).toEqual(['stop']);
    expect(debugActions({ ...view, phase: 'cleaning' })).toEqual([]);
  });

  it('offers one-click removal only when some line can be removed safely', () => {
    expect(debugActions(view)).toContain('remove');
    expect(debugActions({ ...view, removableCount: 0 })).not.toContain('remove');
  });

  it('offers "I reproduced it" only while the conversation is still held', () => {
    expect(debugActions({ ...view, phase: 'waiting' })[0]).toBe('reproduced');
    expect(debugActions({ ...view, canContinue: false })).not.toContain('reproduced');
  });

  it('always lets the user check again or keep the lines on purpose', () => {
    const actions = debugActions({ ...view, lineCount: 0, removableCount: 0 });
    expect(actions).toEqual(['recheck', 'keep']);
  });
});

describe('debugStatusText', () => {
  it('names each phase and the number of lines left', () => {
    expect(debugStatusText({ ...view, phase: 'waiting' })).toBe('Debug mode: waiting for you');
    expect(debugStatusText(view)).toBe('Debug mode: temporary lines left: 3');
    expect(debugStatusText({ ...view, phase: 'running' })).toBe('Debug mode: working');
  });
});

describe('announceDebugNotice', () => {
  it('warns about leftovers with a removal button and says how many need the user', async () => {
    mocks.warning.mockResolvedValue('Remove temporary lines');
    const action = await announceDebugNotice({ kind: 'leftovers', view });
    expect(action).toBe('remove');
    const [text] = mocks.warning.mock.calls[0] as string[];
    expect(text).toContain('still in your files: 3');
    expect(text).toContain('Lines that need you: 1');
  });

  it('returns nothing when the user ignores the notice', async () => {
    mocks.warning.mockResolvedValue(undefined);
    expect(await announceDebugNotice({ kind: 'leftovers', view })).toBeUndefined();
  });

  it('tells the user a search was incomplete and names the tag', async () => {
    mocks.warning.mockResolvedValue(undefined);
    await announceDebugNotice({ kind: 'unchecked', view: { ...view, lineCount: 0 } });
    expect(mocks.warning.mock.calls[0]?.[0]).toContain('CLAW_DEBUG_0123456789ab');
  });

  it('confirms a clean finish and an early stop differently', async () => {
    mocks.info.mockResolvedValue(undefined);
    await announceDebugNotice({ kind: 'clean', early: false });
    await announceDebugNotice({ kind: 'clean', early: true });
    expect(mocks.info.mock.calls[0]?.[0]).toBe('Debug mode finished. No temporary lines are left.');
    expect(mocks.info.mock.calls[1]?.[0]).toContain('stopped early');
  });

  it('asks the user to reproduce the bug while waiting', async () => {
    mocks.info.mockResolvedValue('I reproduced it');
    expect(await announceDebugNotice({ kind: 'waiting', view })).toBe('reproduced');
  });
});
