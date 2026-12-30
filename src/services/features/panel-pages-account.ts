import * as vscode from 'vscode';

import { DEFAULT_MODEL_EFFORT } from '../../core/model-effort';
import { stringList } from '../../core/opt-in-tool-settings';
import { editorAccountUsageRows } from '../account-usage-wording';

import type { ExtensionSnapshot } from '../../core/extension-state';
import type { PanelPage, PanelPageRow } from '../../core/panel-page.types';

function setting(key: string): unknown {
  return vscode.workspace.getConfiguration('clawAI').get(key);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function settingsButton(label: string, key: string): PanelPage['footer'] {
  return [{ label, command: 'workbench.action.openSettings', args: [key], leaves: true }];
}

function editRow(
  title: string,
  value: string,
  command: string,
  args: unknown[] = [],
): PanelPageRow {
  return { title, value, open: { command, args, leaves: true } };
}

export function settingsPage(snapshot: ExtensionSnapshot): PanelPage {
  const open = (title: string, value: string, key: string): PanelPageRow =>
    editRow(title, value, 'workbench.action.openSettings', [key]);
  return {
    title: vscode.l10n.t('Settings'),
    sections: [
      {
        heading: vscode.l10n.t('Account'),
        rows: [
          { title: vscode.l10n.t('Email'), value: snapshot.user?.email ?? '' },
          editRow(vscode.l10n.t('Sign out'), '', 'clawAI.logout'),
        ],
      },
      {
        heading: vscode.l10n.t('Models'),
        rows: [
          editRow(vscode.l10n.t('Default model'), snapshot.selectedModel, 'clawAI.selectModel'),
          open(vscode.l10n.t('Run size'), snapshot.effortMode, 'clawAI.effortMode'),
          open(
            vscode.l10n.t('Model effort'),
            snapshot.modelEffort ?? DEFAULT_MODEL_EFFORT,
            'clawAI.modelEffort',
          ),
          open(vscode.l10n.t('Permission mode'), snapshot.permissionMode, 'clawAI.permissionMode'),
          open(vscode.l10n.t('Output style'), text(setting('outputStyle')), 'clawAI.outputStyle'),
        ],
      },
      {
        heading: vscode.l10n.t('Connections'),
        rows: [{ title: vscode.l10n.t('Server'), value: snapshot.backendUrl }],
      },
    ],
    footer: settingsButton(vscode.l10n.t('All settings'), 'clawAI'),
  };
}

export function serverPage(snapshot: ExtensionSnapshot): PanelPage {
  return {
    title: vscode.l10n.t('Server'),
    sections: [
      {
        heading: vscode.l10n.t('Where ClawAI runs'),
        rows: [
          { title: vscode.l10n.t('Backend'), detail: snapshot.backendUrl, mark: 'ok' },
          { title: vscode.l10n.t('Frontend'), detail: snapshot.frontendUrl ?? '' },
        ],
      },
    ],
    note: vscode.l10n.t('Passwords never enter VS Code.'),
    footer: [{ label: vscode.l10n.t('Sign out'), command: 'clawAI.logout', leaves: true }],
  };
}

export function permissionsPage(snapshot: ExtensionSnapshot): PanelPage {
  const listed = (key: string): PanelPageRow[] => {
    const values = stringList(setting(key));
    return values.length === 0
      ? [{ title: vscode.l10n.t('None'), mark: 'off' }]
      : values.map((title) => ({ title }));
  };
  return {
    title: vscode.l10n.t('Permissions'),
    sections: [
      {
        heading: vscode.l10n.t('Permission mode'),
        rows: [{ title: snapshot.permissionMode, mark: 'info' }],
      },
      { heading: vscode.l10n.t('Blocked commands'), rows: listed('tools.shellDeny') },
      { heading: vscode.l10n.t('Allowed web hosts'), rows: listed('tools.httpAllowHosts') },
    ],
    footer: settingsButton(vscode.l10n.t('Edit in settings'), 'clawAI.tools'),
  };
}

export function usagePage(snapshot: ExtensionSnapshot): PanelPage {
  const rows = editorAccountUsageRows(snapshot).map(({ label, value }) => ({
    title: label,
    value,
  }));
  return {
    title: vscode.l10n.t('Usage'),
    sub: snapshot.entitlements?.plan?.name,
    sections: [
      {
        rows:
          rows.length === 0 ? [{ title: vscode.l10n.t('Not collected yet'), mark: 'off' }] : rows,
      },
    ],
    footer: [{ label: vscode.l10n.t('Show usage'), command: 'clawAI.showUsage', leaves: true }],
  };
}
