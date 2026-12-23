import * as vscode from 'vscode';

import { MediaKeptError } from '../../backend/media-creation-error';
import { createWorkspaceMedia, saveMadeMedia } from '../../infrastructure/media-creation-flow';
import { VscodeMediaWorkspace } from '../../infrastructure/vscode-media-workspace';
import { backendMediaCreation } from '../backend-media-creation';
import {
  askModel,
  askOptions,
  askPath,
  askPrompt,
  confirmMedia,
} from '../media-creation-questions';
import { mediaErrorText } from '../media-creation-wording';

import type { MediaKind } from '../../core/media-creation.types';
import type {
  MediaFlowPorts,
  MediaFlowRequest,
  SavedMedia,
} from '../../infrastructure/media-creation-flow.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

// invariant(safety): the prompt to save again must end; the bytes stay in memory only this long.
const MEDIA_SAVE_AGAIN_ATTEMPTS = 3;

/** "Create Image / Audio / Video": the person picks everything, confirms, and can stop it. */
class MediaCreationFeature implements vscode.Disposable {
  private active: AbortController | undefined;

  constructor(private readonly host: FeatureHost) {}

  dispose(): void {
    this.active?.abort();
  }

  async start(kind: MediaKind): Promise<void> {
    const rootKey = this.admitted();
    if (rootKey === undefined) return;
    const saved = await this.make(kind, rootKey);
    if (saved !== undefined) await this.announce(rootKey, saved);
  }

  private async make(kind: MediaKind, rootKey: string): Promise<SavedMedia | undefined> {
    const stop = new AbortController();
    this.active = stop;
    const ports = this.ports();
    try {
      const request = await this.ask(ports, kind, rootKey);
      return request === undefined ? undefined : await this.create(ports, request, stop);
    } catch (error: unknown) {
      this.host.logger.warn('Media was not created.', error);
      if (error instanceof MediaKeptError && error.made !== undefined) {
        return await this.saveAgain(ports, error);
      }
      void vscode.window.showWarningMessage(mediaErrorText(error));
      return undefined;
    } finally {
      this.active = undefined;
    }
  }

  /**
   * The file is made and paid for. "Save again" only writes the bytes that were
   * already fetched; it never asks the server for another one.
   */
  private async saveAgain(
    ports: MediaFlowPorts,
    first: MediaKeptError,
  ): Promise<SavedMedia | undefined> {
    const again = vscode.l10n.t('Save again');
    let error = first;
    for (let attempt = 0; attempt < MEDIA_SAVE_AGAIN_ATTEMPTS; attempt += 1) {
      const { made, target } = error;
      if (made === undefined || target === undefined) break;
      const choice = await vscode.window.showWarningMessage(mediaErrorText(error), again);
      if (choice !== again) return undefined;
      try {
        return await saveMadeMedia(ports, target, made);
      } catch (retry: unknown) {
        if (!(retry instanceof MediaKeptError)) throw retry;
        error = retry;
      }
    }
    return undefined;
  }

  private ports(): MediaFlowPorts {
    const { files, transactions, stores } = this.host.studio;
    return {
      media: backendMediaCreation(this.host.backend),
      workspace: new VscodeMediaWorkspace(files, transactions, stores.artifacts),
    };
  }

  /** The folder to save in, or undefined after telling the person why not. */
  private admitted(): string | undefined {
    const rootKey = this.host.workspaceScope.snapshot().selectedFolderKey;
    const problem =
      rootKey === undefined || !vscode.workspace.isTrusted
        ? vscode.l10n.t('Open and trust a workspace folder before you create media.')
        : this.notReady();
    if (problem === undefined) return rootKey;
    void vscode.window.showWarningMessage(problem);
    return undefined;
  }

  private notReady(): string | undefined {
    if (!this.host.state.snapshot.connected) return vscode.l10n.t('Sign in to ClawAI first.');
    return this.active === undefined
      ? undefined
      : vscode.l10n.t('ClawAI is already creating a file. Wait for it or stop it first.');
  }

  private async ask(
    ports: MediaFlowPorts,
    kind: MediaKind,
    rootKey: string,
  ): Promise<MediaFlowRequest | undefined> {
    const models = (await ports.media.models()).filter((model) => model.kind === kind);
    if (models.length === 0) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('Your account has no model that can create this.'),
      );
      return undefined;
    }
    const model = await askModel(models);
    const prompt = model === undefined ? undefined : await askPrompt(model);
    if (model === undefined || prompt === undefined) return undefined;
    const options = await askOptions(kind);
    const path = options === undefined ? undefined : await askPath(kind, new Date());
    if (path === undefined) return undefined;
    const request = { model, prompt, ...options, rootKey, path };
    return (await confirmMedia(request, path)) ? request : undefined;
  }

  private create(
    ports: MediaFlowPorts,
    request: MediaFlowRequest,
    stop: AbortController,
  ): Thenable<SavedMedia> {
    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: vscode.l10n.t('ClawAI is creating {0}', request.path),
        cancellable: true,
      },
      async (_progress, token) => {
        const listener = token.onCancellationRequested(() => {
          stop.abort();
        });
        try {
          return await createWorkspaceMedia(ports, request, stop.signal);
        } finally {
          listener.dispose();
        }
      },
    );
  }

  private async announce(rootKey: string, saved: SavedMedia): Promise<void> {
    const open = vscode.l10n.t('Open');
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t('Saved {0}', saved.path),
      open,
    );
    if (choice !== open) return;
    const root = this.host.studio.files.workspaceRootUri(rootKey);
    await vscode.commands.executeCommand(
      'vscode.open',
      vscode.Uri.joinPath(root, ...saved.path.split('/')),
    );
  }
}

export const registerMediaCreation: RegisterFeature = (host) => {
  const feature = new MediaCreationFeature(host);
  return [
    feature,
    vscode.commands.registerCommand('clawAI.createImage', () => feature.start('image')),
    vscode.commands.registerCommand('clawAI.createAudio', () => feature.start('audio')),
    vscode.commands.registerCommand('clawAI.createVideo', () => feature.start('video')),
  ];
};
