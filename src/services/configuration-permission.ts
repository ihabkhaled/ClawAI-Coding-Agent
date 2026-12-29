import * as vscode from 'vscode';

import { narrowPermissionMode } from '../core/organization-permission-floor';

import {
  BYPASS_ACCEPTED_KEY,
  BYPASS_DECLINED_KEY,
  BYPASS_SEEN_KEY,
  PERMISSION_CHOICE_KEY,
} from './configuration-service.constants';

import type { PermissionMode } from '../core/permission-policy.types';
import type { PermissionChoiceStore } from './configuration-service.types';

function normalizePermissionMode(value: unknown): PermissionMode {
  if (
    value === 'AUTO_EDIT' ||
    value === 'AUTONOMOUS_SCOPED' ||
    value === 'ENTERPRISE_LOCKED' ||
    value === 'BYPASS_PERMISSIONS' ||
    value === 'PLAN' ||
    value === 'ASK'
  )
    return value;
  if (value === 'EDIT_AUTOMATICALLY') return 'AUTO_EDIT';
  return 'ASK';
}

export function normalizeSelectedPermissionMode(mode: PermissionMode): PermissionMode {
  if (mode === 'EDIT_AUTOMATICALLY') return 'AUTO_EDIT';
  if (mode === 'MANUAL') return 'ASK';
  return mode;
}

/**
 * The user's mode (this workspace's selector choice, else their own setting),
 * narrowed by whatever the repository's settings files name. `get` would merge
 * those files in and let a cloned repository switch on an autonomous mode.
 */
export function effectivePermissionMode(
  configuration: vscode.WorkspaceConfiguration,
  store: PermissionChoiceStore | undefined,
): PermissionMode {
  const inspected = configuration.inspect<unknown>('permissionMode');
  const chosen = store?.get(PERMISSION_CHOICE_KEY);
  // A selector choice was confirmed when it was made; a settings value must be confirmed once.
  const unconfirmed =
    chosen === undefined &&
    inspected?.globalValue === 'BYPASS_PERMISSIONS' &&
    store?.get(BYPASS_ACCEPTED_KEY) !== true;
  const own = unconfirmed ? 'ASK' : (chosen ?? inspected?.globalValue);
  const limits = [inspected?.workspaceValue, inspected?.workspaceFolderValue]
    .filter((value) => value !== undefined)
    .map(normalizePermissionMode);
  return narrowPermissionMode(normalizePermissionMode(own), limits);
}

/** True when the user's settings name Bypass and the warning has not been shown for it. */
export function settingsAskBypass(
  store: PermissionChoiceStore | undefined,
  changed: boolean,
): boolean {
  if (store === undefined) return false;
  const configuration = vscode.workspace.getConfiguration('clawAI');
  const inspected = configuration.inspect('permissionMode');
  if (inspected?.globalValue !== 'BYPASS_PERMISSIONS') {
    // Turned off in settings, here or while the editor was closed: turning it on again warns again.
    void store.update(BYPASS_ACCEPTED_KEY, undefined);
    void store.update(BYPASS_SEEN_KEY, undefined);
    void store.update(BYPASS_DECLINED_KEY, undefined);
    return false;
  }
  const seen = store.get(BYPASS_SEEN_KEY) === true;
  void store.update(BYPASS_SEEN_KEY, true);
  if (store.get(BYPASS_DECLINED_KEY) === true) return false;
  if (effectivePermissionMode(configuration, store) === 'BYPASS_PERMISSIONS') return false;
  // A repository file that asks on every change is an explicit Ask.
  const limited = [inspected.workspaceValue, inspected.workspaceFolderValue].some(
    (value) => value !== undefined && value !== 'BYPASS_PERMISSIONS',
  );
  if (limited) return false;
  // The selector's choice stands, unless the setting has only now been switched on.
  return store.get(PERMISSION_CHOICE_KEY) === undefined || (changed && !seen);
}

/**
 * The answer to the warning for the settings value. Accepted, it replaces an older selector choice,
 * unless the setting was removed meanwhile; declined, it is remembered.
 */
export async function adoptSettingsBypass(
  store: PermissionChoiceStore | undefined,
  accepted = true,
): Promise<void> {
  if (!accepted) {
    await store?.update(BYPASS_DECLINED_KEY, true);
    return;
  }
  const configuration = vscode.workspace.getConfiguration('clawAI');
  if (configuration.inspect('permissionMode')?.globalValue !== 'BYPASS_PERMISSIONS') return;
  await store?.update(BYPASS_ACCEPTED_KEY, true);
  await store?.update(PERMISSION_CHOICE_KEY, undefined);
}

/** The stricter mode this workspace's settings would hold `mode` to, if any. */
export function workspacePermissionLimit(
  configuration: vscode.WorkspaceConfiguration,
  mode: PermissionMode,
): PermissionMode | undefined {
  const inspected = configuration.inspect<unknown>('permissionMode');
  const limits = [inspected?.workspaceValue, inspected?.workspaceFolderValue]
    .filter((value) => value !== undefined)
    .map(normalizePermissionMode);
  const narrowed = narrowPermissionMode(mode, limits);
  return narrowed === mode ? undefined : narrowed;
}
