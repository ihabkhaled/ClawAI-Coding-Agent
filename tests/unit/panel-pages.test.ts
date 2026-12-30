import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string, ...values: string[]) => message.replace('{0}', values[0] ?? '') },
  env: { language: 'en' },
  Uri: { file: (fsPath: string) => ({ fsPath }) },
  workspace: {
    getConfiguration: () => ({
      get: (key: string) => (key === 'tools.shellDeny' ? ['rm -rf'] : undefined),
    }),
  },
}));

import { permissionsPage } from '../../src/services/features/panel-pages-account';
import {
  filesPage,
  findingsPage,
  historyPage,
  pluginsPage,
  rewindPage,
} from '../../src/services/features/panel-pages-work';
import {
  numberPage,
  panelPageRequestSchema,
  panelPagesFor,
} from '../../src/services/panel-pages/panel-page-registry';

import type { ExtensionSnapshot } from '../../src/core/extension-state';

const now = new Date('2026-12-30T12:00:00Z');

describe('panel pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('never sends a command name to the panel', () => {
    const numbered = numberPage(
      'history',
      historyPage([{ id: 't1', title: 'Fix it', updatedAt: now.toISOString() }], now),
    );
    expect(JSON.stringify(numbered.page)).not.toContain('clawAI.');
    expect(numbered.actions[0]).toMatchObject({ command: 'clawAI.openChat', args: ['t1'] });
  });

  it('accepts only an open or a numbered action from the panel', () => {
    expect(panelPageRequestSchema.safeParse({ kind: 'act', action: 0 }).success).toBe(true);
    expect(panelPageRequestSchema.safeParse({ kind: 'act', action: -1 }).success).toBe(false);
    expect(panelPageRequestSchema.safeParse({ kind: 'act', command: 'x' }).success).toBe(false);
  });

  it('groups chats into pinned, today and earlier and leaves archived ones out', () => {
    const page = historyPage(
      [
        { id: 'a', title: 'Pinned one', isPinned: true },
        { id: 'b', title: 'Now', updatedAt: now.toISOString() },
        { id: 'c', title: 'Old', updatedAt: '2026-01-01T00:00:00Z' },
        { id: 'd', title: 'Gone', isArchived: true },
      ],
      now,
    );
    expect(page.sections.map((section) => section.heading)).toEqual(['Pinned', 'Today', 'Earlier']);
    expect(JSON.stringify(page)).not.toContain('Gone');
  });

  it('says plainly when there is nothing to show', () => {
    expect(findingsPage([]).note).toBe('No findings reported');
    expect(findingsPage([]).footer).toEqual([]);
    expect(filesPage([]).note).toBe('No files delivered yet');
    expect(rewindPage([]).note).toBe('There are no checkpoints yet.');
  });

  it('lists blocked commands, MCP servers and checkpoints newest first', () => {
    const snapshot = { permissionMode: 'ASK' } as ExtensionSnapshot;
    expect(JSON.stringify(permissionsPage(snapshot))).toContain('rm -rf');
    expect(pluginsPage([], ['github']).sections[1]?.rows).toEqual([{ title: 'github' }]);
    const rows = rewindPage([
      { id: '1', label: 'first', createdAt: 1, files: [] },
      { id: '2', label: 'second', createdAt: 2, files: [] },
    ]).sections[0]?.rows;
    expect(rows?.map((row) => row.title)).toEqual(['second', 'first']);
  });

  it('keeps one page list per chat view', async () => {
    const view = {};
    panelPagesFor(view).add('x', () => ({ title: 'X', sections: [] }));
    await expect(panelPagesFor(view).build('x')).resolves.toMatchObject({ title: 'X' });
    await expect(panelPagesFor({}).build('x')).resolves.toBeUndefined();
  });
});
