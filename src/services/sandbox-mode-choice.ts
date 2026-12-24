import { COMMAND_SANDBOX_MODES } from '../core/command-sandbox.constants';

import type { CommandSandboxMode } from '../core/command-sandbox.types';
import type * as vscode from 'vscode';

/** The layers VS Code reports for a setting. A policy value is not in the typings of every version. */
interface SettingLayers {
  readonly policyValue?: unknown;
  readonly globalValue?: unknown;
  readonly globalLocalValue?: unknown;
  readonly globalRemoteValue?: unknown;
  readonly defaultValue?: unknown;
}

/**
 * The sandbox mode and whether a person or a policy chose it.
 *
 * A policy beats the user's value, which beats the default; a workspace value is
 * never read. A value that is not a known mode is a choice nobody can read, so it
 * becomes `auto`, the stricter reading, and still counts as chosen.
 */
export function sandboxModeChoice(configuration: vscode.WorkspaceConfiguration): {
  readonly mode: CommandSandboxMode;
  readonly explicit: boolean;
} {
  const layers = configuration.inspect('commandSandbox.mode') as SettingLayers | undefined;
  const chosen =
    layers?.policyValue ??
    layers?.globalValue ??
    layers?.globalRemoteValue ??
    layers?.globalLocalValue;
  if (chosen === undefined) {
    const fallback = COMMAND_SANDBOX_MODES.find((mode) => mode === layers?.defaultValue);
    return { mode: fallback ?? 'auto', explicit: false };
  }
  return {
    mode: COMMAND_SANDBOX_MODES.find((mode) => mode === chosen) ?? 'auto',
    explicit: true,
  };
}
