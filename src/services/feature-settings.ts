import * as vscode from 'vscode';
import { z } from 'zod';

import { protectedPathListSchema } from '../core/protected-paths';

/**
 * A feature's setting, from the USER's own settings only.
 *
 * `inspect().globalValue` on purpose: a cloned repository's `.vscode/settings.json`
 * must never switch a feature on or loosen it. An invalid value is the fallback.
 */
export function userSetting<T>(key: string, schema: z.ZodType<T>, fallback: T): T {
  const value = vscode.workspace.getConfiguration('clawAI').inspect(key)?.globalValue;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/** Whether git run by the agent also runs the repository's own hooks. Off unless the user says so. */
export function userRunsRepositoryHooks(): boolean {
  return userSetting('git.runRepositoryHooks', z.boolean(), false);
}

/** The user's own additions to the protected files. They can only add to the built-in list. */
export function userProtectedPaths(): readonly string[] {
  return userSetting('protectedPaths', protectedPathListSchema, []);
}
