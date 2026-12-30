import { BACKEND_LOCAL_URL } from '../core/configuration';
import {
  CONNECTION_DEFAULT_MIGRATION_KEY,
  decideConnectionDefaultMigration,
} from '../core/connection-default-migration';
import { type ConnectionDefaultDecision } from '../core/connection-default-migration.types';

import {
  type ConnectionDefaultSettings,
  type LocalSessionProbe,
  type MigrationMemory,
} from './connection-default-migration.types';

async function hasLocalSession(vault: LocalSessionProbe, signal?: AbortSignal): Promise<boolean> {
  try {
    return (await vault.load(BACKEND_LOCAL_URL, signal)) !== null;
  } catch {
    // An unreadable vault is no evidence; the user can pick Local in settings.
    return false;
  }
}

/**
 * Run once per machine on activation. The default connection became CLOUD, so an
 * install that has used LOCAL gets LOCAL written explicitly (global, the setting's
 * declared scope) and the flag is set so this never runs again. Never throws:
 * activation must not depend on it.
 */
export async function migrateConnectionDefault(
  memory: MigrationMemory,
  settings: ConnectionDefaultSettings,
  vault: LocalSessionProbe,
  signal?: AbortSignal,
): Promise<ConnectionDefaultDecision> {
  const done = memory.get(CONNECTION_DEFAULT_MIGRATION_KEY) === true;
  const localSession = done ? false : await hasLocalSession(vault, signal);
  // Cancelled is not "no session": write and mark nothing, so the next start looks again.
  if (signal?.aborted === true) {
    return { writeBackendLocal: false, writeFrontendLocal: false, markDone: false };
  }
  const decision = decideConnectionDefaultMigration({
    ...settings.inspectConnectionDefaults(),
    hasLocalSession: localSession,
    migrationDone: done,
  });
  try {
    if (decision.writeBackendLocal) {
      await settings.writeLocalEnvironment('backendEnvironment');
    }
    if (decision.writeFrontendLocal) {
      await settings.writeLocalEnvironment('frontendEnvironment');
    }
    if (decision.markDone) {
      await memory.update(CONNECTION_DEFAULT_MIGRATION_KEY, true);
    }
  } catch {
    // Not marked done: the next activation retries.
  }
  return decision;
}
