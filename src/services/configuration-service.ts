import * as vscode from 'vscode';

import {
  DEFAULT_AUTOSAVE_POLICY,
  isAutosavePolicy,
  type AutosavePolicy,
} from '../core/autosave-policy';
import { narrowAutoCompactionMode } from '../core/compaction-trigger';
import {
  BACKEND_CLOUD_URL,
  connectionEnvironmentSchema,
  legacyEnvironment,
  normalizeBackendUrl,
  normalizeRoutingMode,
  resolveConnectionEndpoint,
  type ConnectionEnvironment,
  type ConnectionProfile,
  type GlobalConfiguration,
  type RoutingMode,
} from '../core/configuration';
import {
  DEFAULT_CONTEXT_EXCLUDES,
  DEFAULT_MAX_CONTEXT_BYTES,
  DEFAULT_MAX_CONTEXT_FILES,
} from '../core/context-defaults.constants';
import { normalizeEffortMode } from '../core/effort-mode';
import {
  answerFolderChoices,
  folderChoiceApplies,
  namedFolderChoices,
  namedValue,
  ownValue,
  pendingFolderChoices,
  readFolderChoiceRecord,
  type FolderChoiceKey,
  type NamedFolderChoice,
} from '../core/folder-choices';
import { readLifecycleHooks } from '../core/lifecycle-hook';
import { narrowPermissionMode } from '../core/organization-permission-floor';
import { normalizeOutputStyle } from '../core/output-style';
import { readSignaturePolicy, readTrustedPublishers } from '../core/plugin-signature-policy';
import { normalizeSpeedMode } from '../core/speed-mode';
import { normalizeViewDensity } from '../core/view-density';

import {
  AGENT_MODE_CHOICE_KEY,
  FOLDER_CHOICES_KEY,
  NUMBER_SETTING_RANGES,
  PERMISSION_CHOICE_KEY,
  ROUTING_MODE_CHOICE_KEY,
} from './configuration-service.constants';
import { sandboxModeChoice } from './sandbox-mode-choice';

import type { AgentMode } from '../core/agent-mode.types';
import type { CommandSandboxSettings } from '../core/command-sandbox.types';
import type { AutoCompactionMode } from '../core/compaction-trigger.types';
import type { EffortMode } from '../core/effort-mode';
import type { LifecycleHook } from '../core/lifecycle-hook.types';
import type { OutputStyle } from '../core/output-style.types';
import type { PermissionMode } from '../core/permission-policy.types';
import type { PluginSignaturePolicy, TrustedPublishers } from '../core/plugin-signature.types';
import type { SpeedMode } from '../core/speed-mode';
import type { ViewDensity } from '../core/view-density.types';
import type { PermissionChoiceStore } from './configuration-service.types';
import type { ConnectionSettingFacts } from './connection-default-migration.types';

function normalizePermissionMode(value: unknown): PermissionMode {
  if (
    value === 'AUTO_EDIT' ||
    value === 'AUTONOMOUS_SCOPED' ||
    value === 'ENTERPRISE_LOCKED' ||
    value === 'PLAN' ||
    value === 'ASK'
  )
    return value;
  if (value === 'EDIT_AUTOMATICALLY') return 'AUTO_EDIT';
  return 'ASK';
}

function normalizeSelectedPermissionMode(mode: PermissionMode): PermissionMode {
  if (mode === 'BYPASS_PERMISSIONS') return 'AUTONOMOUS_SCOPED';
  if (mode === 'EDIT_AUTOMATICALLY') return 'AUTO_EDIT';
  if (mode === 'MANUAL') return 'ASK';
  return mode;
}

let permissionChoices: PermissionChoiceStore | undefined;

/** Set once at activation; shared because several services construct their own reader. */
export function usePermissionChoiceStore(store: PermissionChoiceStore | undefined): void {
  permissionChoices = store;
}

/**
 * The user's mode (this workspace's selector choice, else their own setting),
 * narrowed by whatever the repository's settings files name. `get` would merge
 * those files in and let a cloned repository switch on an autonomous mode.
 */
function effectivePermissionMode(configuration: vscode.WorkspaceConfiguration): PermissionMode {
  const inspected = configuration.inspect<unknown>('permissionMode');
  const own = permissionChoices?.get(PERMISSION_CHOICE_KEY) ?? inspected?.globalValue;
  const limits = [inspected?.workspaceValue, inspected?.workspaceFolderValue]
    .filter((value) => value !== undefined)
    .map(normalizePermissionMode);
  return narrowPermissionMode(normalizePermissionMode(own), limits);
}

/**
 * A model or effort choice, with a folder's own settings used only after the
 * person said yes to exactly that value in this workspace. Without the private
 * store (a test, or an editor that gave none) nothing is held back.
 */
function appliedValue(configuration: vscode.WorkspaceConfiguration, key: FolderChoiceKey): unknown {
  if (permissionChoices === undefined) return configuration.get<unknown>(key);
  const inspected = configuration.inspect<unknown>(key);
  const named = namedValue(inspected);
  const record = readFolderChoiceRecord(permissionChoices.get(FOLDER_CHOICES_KEY));
  const harmless =
    named === undefined ||
    JSON.stringify(named) === JSON.stringify(ownValue(inspected)) ||
    folderChoiceApplies(record, key, named);
  return harmless ? configuration.get<unknown>(key) : ownValue(inspected);
}

/** The user's selector choice for this workspace, else their own setting. */
function userOwn(
  configuration: vscode.WorkspaceConfiguration,
  key: string,
  choiceKey: string,
): unknown {
  return permissionChoices?.get(choiceKey) ?? configuration.inspect<unknown>(key)?.globalValue;
}

/** A repository may put the user into Plan, never take them out of their own. */
function effectiveAgentMode(configuration: vscode.WorkspaceConfiguration): AgentMode {
  if (userOwn(configuration, 'agentMode', AGENT_MODE_CHOICE_KEY) === 'PLAN') return 'PLAN';
  return configuration.get<AgentMode>('agentMode') ?? 'AUTO';
}

/**
 * A user who keeps prompts local or private stays there: the repository may only
 * name something at least as strict.
 */
function effectiveRoutingMode(configuration: vscode.WorkspaceConfiguration): RoutingMode {
  const own = userOwn(configuration, 'routingMode', ROUTING_MODE_CHOICE_KEY);
  const named = normalizeRoutingMode(configuration.get<unknown>('routingMode') ?? 'AUTO');
  // A folder may always ask for more privacy; only its other choices wait for a yes.
  if (named === 'LOCAL_ONLY') return named;
  if (named === 'PRIVACY_FIRST' && own !== 'LOCAL_ONLY') return named;
  const merged = normalizeRoutingMode(appliedValue(configuration, 'routingMode') ?? 'AUTO');
  if (own !== 'LOCAL_ONLY' && own !== 'PRIVACY_FIRST') return merged;
  return merged === 'LOCAL_ONLY' ? merged : own;
}

/**
 * Automatic compaction starts a paid run with nobody there, so only the user's
 * own setting may choose it; a repository's files can only make it stricter.
 */
function effectiveAutoCompact(configuration: vscode.WorkspaceConfiguration): AutoCompactionMode {
  const inspected = configuration.inspect<unknown>('autoCompact');
  return narrowAutoCompactionMode(inspected?.globalValue ?? inspected?.defaultValue, [
    inspected?.workspaceValue,
    inspected?.workspaceFolderValue,
  ]);
}

/** A repository may exclude more from context, never less than the user does. */
function effectiveExclude(configuration: vscode.WorkspaceConfiguration): string[] {
  const own = configuration.inspect<unknown>('exclude')?.globalValue;
  const base = own === undefined ? [...DEFAULT_CONTEXT_EXCLUDES] : stringList(own);
  return [...new Set([...base, ...stringList(configuration.get<unknown>('exclude'))])];
}

/**
 * The first workspace folder, used only so a `resource`-scoped setting's
 * workspace-folder value resolves. `vscode.workspace.getConfiguration`
 * reports `workspaceFolderValue` only when it was itself read with a
 * resource; in a multi-root workspace there is no single "current" folder
 * outside a running command, so the first one stands in, the same folder a
 * read with no resource at all would implicitly favor.
 */
function primaryWorkspaceResource(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

/**
 * `selectedModel`/`fallbackModels`, read so a workspace-folder override wins
 * over the workspace value, which wins over the default — exactly what
 * `WorkspaceConfiguration.get` already does once the configuration object
 * itself carries a resource; without one it never reports a folder value.
 */
function folderAwareConfiguration(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration('clawAI', primaryWorkspaceResource());
}

/**
 * Clears a stale workspace-folder override of `selectedModel`, if the current
 * folder has one.
 *
 * `selectRoutingMode`/`selectManual` already clear or replace the
 * workspace-level value so switching modes never resumes a model the user
 * never chose under the new one; without this, a folder-level override set
 * earlier would keep silently winning over that fresh choice, which is the
 * same stale-key surprise under a more specific scope.
 */
async function clearSelectedModelFolderOverride(): Promise<void> {
  const resource = primaryWorkspaceResource();
  if (resource === undefined) return;
  const configuration = vscode.workspace.getConfiguration('clawAI', resource);
  if (configuration.inspect<string>('selectedModel')?.workspaceFolderValue === undefined) return;
  await configuration.update(
    'selectedModel',
    undefined,
    vscode.ConfigurationTarget.WorkspaceFolder,
  );
}

export interface RuntimeConfiguration extends GlobalConfiguration {
  agentMode: AgentMode;
  viewDensity: ViewDensity;
  outputStyle: OutputStyle;
  autoCompact: AutoCompactionMode;
  /** Put a summary of the workspace's CLAUDE.md / AGENTS.md in front of each agent run; on unless `false`. */
  loadKnowledge?: boolean;
  browserOrigins: string[];
  /** The user-level part of `browserOrigins`; only it may open private addresses. */
  userBrowserOrigins: string[];
  telemetryEndpoint: string;
  /** Legacy: read only to move it into SecretStorage once, then cleared. Never sent. */
  telemetryHeaders: Record<string, string>;
  /** Malformed entries are dropped as a group rather than half-applied. */
  hooks: readonly LifecycleHook[];
  backendCustomUrl?: string;
  backendEnvironment?: ConnectionEnvironment;
  backendUrl: string;
  effortMode: EffortMode;
  speedMode: SpeedMode;
  frontendCustomUrl?: string;
  frontendEnvironment?: ConnectionEnvironment;
  frontendUrl?: string;
  historyLimit: number;
  permissionMode: PermissionMode;
  requestTimeoutMs: number;
  autosave: AutosavePolicy;
  /** `clawAI.fallbackModels`: models tried in order when the selected one stays rate limited. */
  fallbackModels?: readonly string[];
  /** `clawAI.codeLensEnabled`: off by default (item 17, feature backlog). */
  codeLensEnabled: boolean;
}

function normalizeAutosavePolicy(value: unknown): AutosavePolicy {
  return isAutosavePolicy(value) ? value : DEFAULT_AUTOSAVE_POLICY;
}

/**
 * A numeric setting inside its declared range. Anything that is not a finite
 * number (a string, NaN, null) is the default; a number outside the range is
 * pulled to the nearest end, and a fraction is rounded, so a bad value in
 * settings.json can never reach a timer, a list size or a request.
 */
function numberSetting(
  configuration: vscode.WorkspaceConfiguration,
  key: keyof typeof NUMBER_SETTING_RANGES,
  fallback: number,
): number {
  const value = configuration.get<unknown>(key);
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const { min, max } = NUMBER_SETTING_RANGES[key];
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Where run spans are sent, when anywhere.
 *
 * Read as a pair because they are one decision: an endpoint with no headers is
 * common, headers with no endpoint mean nothing, and splitting them across the
 * reader would let one be updated without the other.
 */
function telemetrySettings(
  configuration: vscode.WorkspaceConfiguration,
): Pick<RuntimeConfiguration, 'telemetryEndpoint' | 'telemetryHeaders'> {
  return {
    telemetryEndpoint: stringOr(configuration.get<unknown>('telemetryEndpoint')),
    telemetryHeaders: configuration.get<Record<string, string>>('telemetryHeaders') ?? {},
  };
}

function stringOr(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

/**
 * The command sandbox settings, read from user or machine scope only.
 *
 * `inspect` rather than `get`, because `get` merges workspace settings, and a
 * cloned repository's `.vscode/settings.json` must not be able to switch the
 * sandbox off, open the network, or pick the image its own commands run in.
 */
export function readCommandSandboxSettings(
  configuration: vscode.WorkspaceConfiguration,
): CommandSandboxSettings {
  const userValue = (key: string): unknown => {
    const inspected = configuration.inspect(key);
    return inspected?.globalValue ?? inspected?.defaultValue;
  };
  const image = userValue('commandSandbox.dockerImage');
  return {
    ...sandboxModeChoice(configuration),
    dockerImage: typeof image === 'string' ? image : '',
    allowNetwork: userValue('commandSandbox.allowNetwork') === true,
    allowedHosts: stringList(userValue('commandSandbox.allowedHosts')),
  };
}

/** Hooks run programs, so only the user's own settings may name them. */
function userHooks(configuration: vscode.WorkspaceConfiguration): readonly LifecycleHook[] {
  const value = configuration.inspect<unknown>('hooks')?.globalValue;
  return readLifecycleHooks(value).hooks;
}

/**
 * The allowed browser origins from the user's own settings. `get` merges the
 * workspace in, and a cloned repository must not be able to point the agent's
 * browser into this computer or its network.
 */
export function userBrowserOrigins(configuration: vscode.WorkspaceConfiguration): string[] {
  return stringList(configuration.inspect<unknown>('browserOrigins')?.globalValue);
}

export class ConfigurationService {
  /** A pick still being written to the settings; it counts from the moment it is made. */
  private picking: Pick<RuntimeConfiguration, 'routingMode' | 'selectedModel'> | undefined;

  private async pick(
    choice: Pick<RuntimeConfiguration, 'routingMode' | 'selectedModel'>,
    write: () => Promise<void>,
  ): Promise<void> {
    this.picking = choice;
    try {
      await write();
    } finally {
      if (this.picking === choice) this.picking = undefined;
    }
  }

  /** The user-level setting only: a workspace `settings.json` is repository content. */
  mcpServers(): unknown {
    return vscode.workspace.getConfiguration('clawAI').inspect<unknown>('mcpServers')?.globalValue;
  }

  /** The marketplaces a user added; anything that is not a string is dropped. */
  pluginMarketplaces(): string[] {
    return stringList(
      vscode.workspace.getConfiguration('clawAI').get<unknown>('pluginMarketplaces'),
    );
  }

  /** Publisher id to base64 Ed25519 public key; a malformed value trusts nobody. */
  trustedPluginPublishers(): TrustedPublishers {
    return (
      readTrustedPublishers(
        vscode.workspace.getConfiguration('clawAI').inspect<unknown>('trustedPluginPublishers')
          ?.globalValue,
      ) ?? {}
    );
  }

  /** `off`, `warn` or `require`; the user-level setting only, as a repository must not loosen it. */
  pluginSignaturePolicy(): PluginSignaturePolicy {
    return readSignaturePolicy(
      vscode.workspace.getConfiguration('clawAI').inspect<unknown>('pluginSignaturePolicy')
        ?.globalValue,
    );
  }

  async savePluginMarketplaces(sources: readonly string[]): Promise<void> {
    await vscode.workspace
      .getConfiguration('clawAI')
      .update('pluginMarketplaces', [...sources], vscode.ConfigurationTarget.Global);
  }

  /** Read per call so a settings change applies to the next command. */
  commandSandbox(): CommandSandboxSettings {
    return readCommandSandboxSettings(vscode.workspace.getConfiguration('clawAI'));
  }

  /** Opt-in for intranet plugin marketplaces; machine scope, so a repository cannot set it. */
  allowPrivatePluginSources(): boolean {
    return (
      vscode.workspace.getConfiguration('clawAI').get<unknown>('allowPrivatePluginSources') === true
    );
  }

  zeroDataRetention(): boolean {
    return vscode.workspace.getConfiguration('clawAI').get<unknown>('zeroDataRetention') === true;
  }

  /** Whether a limit-refusal notice goes to the status bar instead of a popup toast. */
  suppressLimitRefusals(): boolean {
    return (
      vscode.workspace
        .getConfiguration('clawAI')
        .get<boolean>('notifications.suppressLimitRefusals') === true
    );
  }

  hasConfiguredBackendUrl(): boolean {
    const inspected = vscode.workspace.getConfiguration('clawAI').inspect<string>('backendUrl');
    return inspected?.globalValue !== undefined;
  }

  /** What the one-time default migration needs: which settings the user set themselves. */
  inspectConnectionDefaults(): ConnectionSettingFacts {
    const configuration = vscode.workspace.getConfiguration('clawAI');
    const isSet = (key: string): boolean => {
      const inspected = configuration.inspect<string>(key);
      return (
        inspected?.globalValue !== undefined ||
        inspected?.workspaceValue !== undefined ||
        inspected?.workspaceFolderValue !== undefined
      );
    };
    return {
      backendEnvironmentExplicit: isSet('backendEnvironment'),
      frontendEnvironmentExplicit: isSet('frontendEnvironment'),
      legacyBackendUrl: configuration.inspect<string>('backendUrl')?.globalValue,
    };
  }

  async writeLocalEnvironment(
    setting: 'backendEnvironment' | 'frontendEnvironment',
  ): Promise<void> {
    await vscode.workspace
      .getConfiguration('clawAI')
      .update(setting, 'LOCAL', vscode.ConfigurationTarget.Global);
  }

  async saveBackendUrl(value: string): Promise<string> {
    const normalized = normalizeBackendUrl(value);
    await vscode.workspace
      .getConfiguration('clawAI')
      .update('backendUrl', normalized, vscode.ConfigurationTarget.Global);
    return normalized;
  }

  async saveConnectionProfile(profile: ConnectionProfile): Promise<RuntimeConfiguration> {
    const backendUrl = resolveConnectionEndpoint(
      'backend',
      profile.backendEnvironment,
      profile.backendCustomUrl,
    );
    const frontendUrl = resolveConnectionEndpoint(
      'frontend',
      profile.frontendEnvironment,
      profile.frontendCustomUrl,
    );
    const configuration = vscode.workspace.getConfiguration('clawAI');
    const backendCustomUrl =
      profile.backendEnvironment === 'CUSTOM'
        ? backendUrl
        : (configuration.get<string>('backendCustomUrl') ?? '');
    const frontendCustomUrl =
      profile.frontendEnvironment === 'CUSTOM'
        ? frontendUrl
        : (configuration.get<string>('frontendCustomUrl') ?? '');
    await configuration.update(
      'backendCustomUrl',
      backendCustomUrl,
      vscode.ConfigurationTarget.Global,
    );
    await configuration.update(
      'frontendCustomUrl',
      frontendCustomUrl,
      vscode.ConfigurationTarget.Global,
    );
    await configuration.update(
      'backendEnvironment',
      profile.backendEnvironment,
      vscode.ConfigurationTarget.Global,
    );
    await configuration.update(
      'frontendEnvironment',
      profile.frontendEnvironment,
      vscode.ConfigurationTarget.Global,
    );
    await configuration.update('backendUrl', backendUrl, vscode.ConfigurationTarget.Global);
    return this.read();
  }

  read(): RuntimeConfiguration {
    const configuration = vscode.workspace.getConfiguration('clawAI');
    const folderAware = folderAwareConfiguration();
    const legacyBackendUrl = normalizeBackendUrl(
      configuration.get<string>('backendUrl') ?? BACKEND_CLOUD_URL,
    );
    const backendEnvironment = connectionEnvironmentSchema
      .catch(legacyEnvironment(legacyBackendUrl))
      .parse(configuration.get<unknown>('backendEnvironment'));
    const frontendEnvironment = connectionEnvironmentSchema
      .catch('CLOUD')
      .parse(configuration.get<unknown>('frontendEnvironment'));
    const backendCustomUrl =
      configuration.get<string>('backendCustomUrl') ??
      (backendEnvironment === 'CUSTOM' ? legacyBackendUrl : '');
    const frontendCustomUrl = configuration.get<string>('frontendCustomUrl') ?? '';
    return {
      agentMode: effectiveAgentMode(configuration),
      viewDensity: normalizeViewDensity(configuration.get<unknown>('viewDensity')),
      outputStyle: normalizeOutputStyle(configuration.get<unknown>('outputStyle')),
      hooks: userHooks(configuration),
      effortMode: normalizeEffortMode(appliedValue(configuration, 'effortMode')),
      speedMode: normalizeSpeedMode(configuration.get<unknown>('speedMode')),
      backendCustomUrl,
      backendEnvironment,
      backendUrl: resolveConnectionEndpoint('backend', backendEnvironment, backendCustomUrl),
      frontendCustomUrl,
      frontendEnvironment,
      frontendUrl: resolveConnectionEndpoint('frontend', frontendEnvironment, frontendCustomUrl),
      requestTimeoutMs: numberSetting(configuration, 'requestTimeoutMs', 60_000),
      ...(this.picking ?? {
        routingMode: effectiveRoutingMode(configuration),
        selectedModel: stringOr(appliedValue(folderAware, 'selectedModel')),
      }),
      fallbackModels: stringList(appliedValue(folderAware, 'fallbackModels')),
      maxContextBytes: numberSetting(configuration, 'maxContextBytes', DEFAULT_MAX_CONTEXT_BYTES),
      maxContextFiles: numberSetting(configuration, 'maxContextFiles', DEFAULT_MAX_CONTEXT_FILES),
      exclude: effectiveExclude(configuration),
      historyLimit: numberSetting(configuration, 'historyLimit', 50),
      permissionMode: effectivePermissionMode(configuration),
      autosave: normalizeAutosavePolicy(configuration.get<unknown>('autosave')),
      autoCompact: effectiveAutoCompact(configuration),
      loadKnowledge: configuration.get<unknown>('loadKnowledge') !== false,
      browserOrigins: stringList(configuration.get<unknown>('browserOrigins')),
      userBrowserOrigins: userBrowserOrigins(configuration),
      codeLensEnabled: configuration.get<unknown>('codeLensEnabled') === true,
      ...telemetrySettings(configuration),
    };
  }

  outputStyle(): OutputStyle {
    return normalizeOutputStyle(vscode.workspace.getConfiguration('clawAI').get('outputStyle'));
  }

  async selectOutputStyle(style: OutputStyle): Promise<void> {
    await vscode.workspace
      .getConfiguration('clawAI')
      .update('outputStyle', style, vscode.ConfigurationTarget.Workspace);
  }

  async selectViewDensity(density: ViewDensity): Promise<void> {
    await vscode.workspace
      .getConfiguration('clawAI')
      .update('viewDensity', density, vscode.ConfigurationTarget.Workspace);
  }

  async selectAgentMode(mode: AgentMode): Promise<void> {
    await permissionChoices?.update(AGENT_MODE_CHOICE_KEY, mode);
    await vscode.workspace
      .getConfiguration('clawAI')
      .update('agentMode', mode, vscode.ConfigurationTarget.Workspace);
  }

  async selectEffortMode(mode: EffortMode): Promise<void> {
    await vscode.workspace
      .getConfiguration('clawAI')
      .update('effortMode', mode, vscode.ConfigurationTarget.Workspace);
    await this.acceptOwnChoice(['effortMode']);
  }

  async selectSpeedMode(mode: SpeedMode): Promise<void> {
    await vscode.workspace
      .getConfiguration('clawAI')
      .update('speedMode', mode, vscode.ConfigurationTarget.Workspace);
  }

  /**
   * Keeps the selector's choice outside every settings file. False when it did
   * not take effect: no private store, or the workspace names a stricter mode.
   */
  async selectPermissionMode(mode: PermissionMode): Promise<boolean> {
    if (permissionChoices === undefined) return false;
    const canonicalMode = normalizeSelectedPermissionMode(mode);
    await permissionChoices.update(PERMISSION_CHOICE_KEY, canonicalMode);
    return effectivePermissionMode(vscode.workspace.getConfiguration('clawAI')) === canonicalMode;
  }

  async selectAuto(): Promise<void> {
    await this.selectRoutingMode('AUTO');
  }

  /**
   * Hands model choice back to the router under a named strategy.
   *
   * The stored model is cleared with it. Leaving a stale key behind means the
   * next mode change reads a model the user never chose under this strategy,
   * and a local-only run resuming a cloud model is exactly the surprise the
   * mode was picked to avoid.
   */
  async selectRoutingMode(mode: RoutingMode): Promise<void> {
    await this.pick({ routingMode: mode, selectedModel: '' }, async () => {
      const configuration = vscode.workspace.getConfiguration('clawAI');
      await permissionChoices?.update(ROUTING_MODE_CHOICE_KEY, mode);
      await configuration.update('routingMode', mode, vscode.ConfigurationTarget.Workspace);
      await configuration.update('selectedModel', '', vscode.ConfigurationTarget.Workspace);
      await clearSelectedModelFolderOverride();
      await this.acceptOwnChoice(['routingMode', 'selectedModel']);
    });
  }

  async selectManual(modelKey: string): Promise<void> {
    await this.pick({ routingMode: 'MANUAL_MODEL', selectedModel: modelKey }, async () => {
      const configuration = vscode.workspace.getConfiguration('clawAI');
      await permissionChoices?.update(ROUTING_MODE_CHOICE_KEY, 'MANUAL_MODEL');
      await clearSelectedModelFolderOverride();
      await configuration.update('selectedModel', modelKey, vscode.ConfigurationTarget.Workspace);
      await configuration.update(
        'routingMode',
        'MANUAL_MODEL',
        vscode.ConfigurationTarget.Workspace,
      );
      await this.acceptOwnChoice(['routingMode', 'selectedModel']);
    });
  }

  /** Model and effort choices this folder's settings name that nobody has said yes or no to yet. */
  pendingFolderChoices(): NamedFolderChoice[] {
    if (permissionChoices === undefined) return [];
    const record = readFolderChoiceRecord(permissionChoices.get(FOLDER_CHOICES_KEY));
    return pendingFolderChoices(this.namedChoices(), record);
  }

  /** The person's answer to those: yes uses the folder's values here, no keeps their own. */
  async answerFolderChoices(choices: readonly NamedFolderChoice[], accept: boolean): Promise<void> {
    if (permissionChoices === undefined) return;
    const record = readFolderChoiceRecord(permissionChoices.get(FOLDER_CHOICES_KEY));
    await permissionChoices.update(
      FOLDER_CHOICES_KEY,
      answerFolderChoices(record, choices, accept),
    );
  }

  /** A choice made in the pickers is the person's own, so it needs no question. */
  private async acceptOwnChoice(keys: readonly FolderChoiceKey[]): Promise<void> {
    const own = this.namedChoices().filter((choice) => keys.includes(choice.key));
    if (own.length > 0) await this.answerFolderChoices(own, true);
  }

  private namedChoices(): NamedFolderChoice[] {
    const configuration = folderAwareConfiguration();
    return namedFolderChoices((key) => configuration.inspect<unknown>(key));
  }
}
