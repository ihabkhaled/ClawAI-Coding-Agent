import { beforeEach, describe, expect, it, vi } from 'vitest';

const { executeCommand, showQuickPick } = vi.hoisted(() => ({
  executeCommand: vi.fn(),
  showQuickPick: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  commands: { executeCommand },
  window: { showQuickPick },
}));

import { showStatusMenu } from '../../src/services/features/composer-bar-feature';

interface Item {
  readonly label: string;
  readonly run: readonly string[];
}

describe('status bar menu', () => {
  beforeEach(() => {
    executeCommand.mockReset();
    showQuickPick.mockReset();
  });

  it('runs the command of the chosen row', async () => {
    showQuickPick.mockImplementation((items: readonly Item[]) =>
      Promise.resolve(items.find((item) => item.label === 'Usage')),
    );
    await showStatusMenu();
    expect(executeCommand).toHaveBeenCalledWith('clawAI.showUsage');
  });

  it('does nothing when the menu is dismissed', async () => {
    showQuickPick.mockResolvedValue(undefined);
    await showStatusMenu();
    expect(executeCommand).not.toHaveBeenCalled();
  });
});
