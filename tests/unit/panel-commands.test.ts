import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { PANEL_COMMAND_NAMES, PANEL_COMMANDS } from '../../src/core/panel-commands.constants';
import { panelCommandDescriptions } from '../../src/services/panel-command-l10n';

/** Names that would change what the agent may do: never a keyboard shortcut for these. */
const FORBIDDEN = ['auto', 'yolo', 'allow', 'permissions', 'trust', 'bypass', 'sandbox', 'approve'];

describe('the panel commands', () => {
  it('ship the keyboard commands the owner asked for', () => {
    for (const name of [
      'compact',
      'clear',
      'model',
      'plan',
      'review',
      'undo',
      'usage',
      'connect',
      'export',
    ]) {
      expect(PANEL_COMMAND_NAMES).toContain(name);
    }
  });

  it('use each name and each editor command once', () => {
    expect(new Set(PANEL_COMMAND_NAMES).size).toBe(PANEL_COMMANDS.length);
    const targets = PANEL_COMMANDS.map(({ command, argument }) => `${command}:${argument ?? ''}`);
    expect(new Set(targets).size).toBe(PANEL_COMMANDS.length);
  });

  it.each(PANEL_COMMANDS)('/$name is a typeable name for a fixed clawAI command', (entry) => {
    expect(entry.name).toMatch(/^[a-z][a-z0-9-]{1,63}$/u);
    expect(entry.command).toMatch(/^clawAI\.[A-Za-z]+$/u);
    expect(FORBIDDEN).not.toContain(entry.name);
  });

  it('pass a fixed argument to one command only, the report for today', () => {
    const withArgument = PANEL_COMMANDS.filter(({ argument }) => argument !== undefined);
    expect(withArgument).toEqual([
      { name: 'today', command: 'clawAI.showDailyReport', argument: 'today' },
    ]);
  });

  it('describe every command, and no command that does not exist', () => {
    const descriptions = panelCommandDescriptions();
    expect(Object.keys(descriptions).sort()).toEqual([...PANEL_COMMAND_NAMES].sort());
    for (const text of Object.values(descriptions)) expect(text.length).toBeGreaterThan(10);
  });
});
