import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  showInformationMessage: vi.fn(),
  showErrorMessage: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_m, index: string) => args[Number(index)] ?? ''),
  },
  window: {
    showInformationMessage: host.showInformationMessage,
    showErrorMessage: host.showErrorMessage,
  },
}));

const { fixWithClawAi } = await import('../../src/services/fix-with-clawai-command');

import type { FixWithClawAiInput } from '../../src/core/fix-with-clawai.types';

const diagnosticInput: FixWithClawAiInput = {
  kind: 'diagnostic',
  path: 'src/a.ts',
  line: 3,
  column: 5,
  message: "Property 'x' does not exist.",
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('fixWithClawAi', () => {
  it('opens a run with the file, range and message filled in', async () => {
    const openRun = vi.fn().mockResolvedValue(undefined);
    await fixWithClawAi({ workspaceTrusted: () => true, openRun }, diagnosticInput);

    expect(openRun).toHaveBeenCalledOnce();
    const request = openRun.mock.calls[0]?.[0];
    expect(request.path).toBe('src/a.ts');
    expect(request.range).toEqual({ startLine: 3, startColumn: 5, endLine: 3, endColumn: 5 });
    expect(request.message).toContain("Property 'x' does not exist.");
  });

  it('does not open a run in an untrusted workspace', async () => {
    const openRun = vi.fn();
    await fixWithClawAi({ workspaceTrusted: () => false, openRun }, diagnosticInput);

    expect(openRun).not.toHaveBeenCalled();
    expect(host.showInformationMessage).toHaveBeenCalledWith(
      'Fix with ClawAI needs a trusted workspace.',
    );
  });

  it('refuses a diagnostic on an unsafe path without opening a run', async () => {
    const openRun = vi.fn();
    await fixWithClawAi(
      { workspaceTrusted: () => true, openRun },
      { ...diagnosticInput, path: '../sibling-checkout/a.ts' },
    );

    expect(openRun).not.toHaveBeenCalled();
    expect(host.showErrorMessage).toHaveBeenCalledWith('That file cannot be opened in a fix run.');
  });

  it('refuses an empty message without opening a run', async () => {
    const openRun = vi.fn();
    await fixWithClawAi(
      { workspaceTrusted: () => true, openRun },
      { ...diagnosticInput, message: '   ' },
    );

    expect(openRun).not.toHaveBeenCalled();
    expect(host.showErrorMessage).toHaveBeenCalledWith(
      'There is nothing to fix: the message is empty.',
    );
  });

  it('opens a run for a failed test the same way as a diagnostic', async () => {
    const openRun = vi.fn().mockResolvedValue(undefined);
    await fixWithClawAi(
      { workspaceTrusted: () => true, openRun },
      {
        kind: 'failed-test',
        path: 'tests/unit/a.test.ts',
        testName: 'adds numbers',
        message: 'expected 2 to be 3',
      },
    );

    expect(openRun).toHaveBeenCalledOnce();
    const request = openRun.mock.calls[0]?.[0];
    expect(request.path).toBe('tests/unit/a.test.ts');
    expect(request.message).toContain('adds numbers');
  });
});
