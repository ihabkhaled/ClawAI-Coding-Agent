import {
  folderChoiceApplies,
  namedValue,
  ownValue,
  readFolderChoiceRecord,
} from '../core/folder-choices';
import { parseModelEffort } from '../core/model-effort';

import { FOLDER_CHOICES_KEY } from './configuration-service.constants';

import type { FolderChoiceKey } from '../core/folder-choices';
import type { ModelEffort } from '../core/model-effort';
import type { PermissionChoiceStore } from './configuration-service.types';
import type * as vscode from 'vscode';

/**
 * A model or effort choice, with a folder's own settings used only after the
 * person said yes to exactly that value in this workspace. Without the private
 * store (a test, or an editor that gave none) nothing is held back.
 */
export function folderGatedValue(
  configuration: vscode.WorkspaceConfiguration,
  key: FolderChoiceKey,
  store: PermissionChoiceStore | undefined,
): unknown {
  if (store === undefined) return configuration.get<unknown>(key);
  const inspected = configuration.inspect<unknown>(key);
  const named = namedValue(inspected);
  const record = readFolderChoiceRecord(store.get(FOLDER_CHOICES_KEY));
  const harmless =
    named === undefined ||
    JSON.stringify(named) === JSON.stringify(ownValue(inspected)) ||
    folderChoiceApplies(record, key, named);
  return harmless ? configuration.get<unknown>(key) : ownValue(inspected);
}

/**
 * The model effort somebody set, after the folder consent gate; undefined while nobody did, and then nothing is
 * sent. A folder value nobody agreed to falls back to the person's own setting, never to a default they did not pick.
 */
export function writtenModelEffort(
  configuration: vscode.WorkspaceConfiguration,
  store: PermissionChoiceStore | undefined,
): ModelEffort | undefined {
  const inspected = configuration.inspect<unknown>('modelEffort');
  const written = namedValue(inspected) ?? inspected?.globalValue;
  if (written === undefined) return undefined;
  const used = folderGatedValue(configuration, 'modelEffort', store);
  return used === written || inspected?.globalValue !== undefined
    ? parseModelEffort(used)
    : undefined;
}
