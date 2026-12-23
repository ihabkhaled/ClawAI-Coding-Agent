import * as vscode from 'vscode';

import { BROWSER_DEFAULT_ENGINE, BROWSER_GUARDED_ENGINES } from '../core/browser-engine.constants';

import type { BrowserEngine } from '../core/browser-engine.types';

/**
 * The default engine, from the USER's own settings only: a cloned repository
 * must not pick which program is started. Anything unknown is the default.
 */
export function userBrowserEngine(): BrowserEngine {
  const value = vscode.workspace
    .getConfiguration('clawAI')
    .inspect<unknown>('browser.engine')?.globalValue;
  return BROWSER_GUARDED_ENGINES.find((engine) => engine === value) ?? BROWSER_DEFAULT_ENGINE;
}
