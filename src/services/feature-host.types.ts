import type { BackendClient } from '../backend/backend-client';
import type { ExtensionState } from '../core/extension-state';
import type { OutputLogger } from '../infrastructure/output-logger';
import type { ChatViewProvider } from '../webview/chat-view-provider';
import type { AgentCoordinator } from './agent-coordinator';
import type { ConfigurationService } from './configuration-service';
import type { SafeEditService } from './safe-edit-service';
import type { VscodeRuntimeStudio } from './vscode-runtime-studio';
import type { WorkspaceScopeService } from './workspace-scope-service';
import type * as vscode from 'vscode';

/** One bounded question to a model outside the conversation, on the user's own meter. */
export interface ModelHelper {
  ask(input: ModelHelperRequest, signal?: AbortSignal): Promise<string>;
}

export interface ModelHelperRequest {
  /** Shown as the archived helper thread's title; already translated or a fixed English label. */
  readonly title: string;
  readonly prompt: string;
  /** A catalogue model key. The user's current selection (or AUTO) when omitted. */
  readonly modelKey?: string;
}

/**
 * Everything a feature may reach, handed to it once by `registerFeatures`.
 *
 * A feature is wired from its own file in `src/services/features/`, so adding
 * one never grows `extension.ts`, the coordinator or the studio.
 */
export interface FeatureHost {
  readonly context: vscode.ExtensionContext;
  readonly state: ExtensionState;
  readonly logger: OutputLogger;
  readonly configuration: ConfigurationService;
  readonly workspaceScope: WorkspaceScopeService;
  readonly coordinator: AgentCoordinator;
  readonly chatView: ChatViewProvider;
  readonly models: ModelHelper;
  /** The live client; read per call because reconnecting replaces it. */
  readonly backend: () => BackendClient;
  /** The reviewed, atomic, undoable edit path. */
  readonly safeEdits: SafeEditService;
  /** Git, sub-agents, findings, journals, schedules, files and policy of the running studio. */
  readonly studio: VscodeRuntimeStudio;
}

/** Anything with a `dispose`; a feature may return its own services, not only VS Code's class. */
export interface FeatureDisposable {
  dispose(): unknown;
}

export type RegisterFeature = (host: FeatureHost) => readonly FeatureDisposable[];
