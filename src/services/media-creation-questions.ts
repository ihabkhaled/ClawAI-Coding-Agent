import * as vscode from 'vscode';

import { mediaPathCandidates } from '../core/media-creation';
import { MEDIA_PROMPT_MAX_CHARS, MEDIA_VIDEO_SECONDS } from '../core/media-creation.constants';

import { mediaConfirmQuestion, mediaShapeText } from './media-creation-wording';

import type {
  MediaCreationRequest,
  MediaKind,
  MediaModel,
  MediaShape,
} from '../core/media-creation.types';

type Picked<T> = vscode.QuickPickItem & { readonly value: T };

const DEFAULT_EXTENSION: Readonly<Record<MediaKind, string>> = {
  image: '.png',
  audio: '.mp3',
  video: '.mp4',
};

export async function askModel(models: readonly MediaModel[]): Promise<MediaModel | undefined> {
  const items = models.map((model): Picked<MediaModel> => ({
    label: model.displayName,
    description: model.id,
    ...(model.audioStyle === undefined
      ? {}
      : {
          detail:
            model.audioStyle === 'music'
              ? vscode.l10n.t('Makes a short piece of music')
              : vscode.l10n.t('Reads your text aloud'),
        }),
    value: model,
  }));
  const choice = await vscode.window.showQuickPick(items, {
    placeHolder: vscode.l10n.t('Choose the model'),
    ignoreFocusOut: true,
  });
  return choice?.value;
}

export async function askPrompt(model: MediaModel): Promise<string | undefined> {
  const text = await vscode.window.showInputBox({
    prompt:
      model.audioStyle === 'speech'
        ? vscode.l10n.t('The text to read aloud')
        : vscode.l10n.t('Describe what to create'),
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.trim().length === 0 || value.trim().length > MEDIA_PROMPT_MAX_CHARS
        ? vscode.l10n.t('Enter 1 to {0} characters.', String(MEDIA_PROMPT_MAX_CHARS))
        : undefined,
  });
  return text?.trim();
}

async function askSeconds(): Promise<number | undefined> {
  const { min, max } = MEDIA_VIDEO_SECONDS;
  const items = Array.from({ length: max - min + 1 }, (_, index): Picked<number> => ({
    label: vscode.l10n.t('{0} seconds', String(min + index)),
    value: min + index,
  }));
  const choice = await vscode.window.showQuickPick(items, {
    placeHolder: vscode.l10n.t('How long should the video be?'),
    ignoreFocusOut: true,
  });
  return choice?.value;
}

async function askShape(kind: MediaKind): Promise<MediaShape | undefined> {
  const shapes: readonly MediaShape[] =
    kind === 'video' ? ['landscape', 'portrait'] : ['square', 'landscape', 'portrait'];
  const choice = await vscode.window.showQuickPick(
    shapes.map((value): Picked<MediaShape> => ({ label: mediaShapeText(value), value })),
    { placeHolder: vscode.l10n.t('Choose the shape'), ignoreFocusOut: true },
  );
  return choice?.value;
}

/** Length and shape where the kind has them; undefined when a question was dismissed. */
export async function askOptions(
  kind: MediaKind,
): Promise<Pick<MediaCreationRequest, 'seconds' | 'shape'> | undefined> {
  if (kind === 'audio') return {};
  const seconds = kind === 'video' ? await askSeconds() : undefined;
  if (kind === 'video' && seconds === undefined) return undefined;
  const shape = await askShape(kind);
  return shape === undefined ? undefined : { seconds, shape };
}

function isUsablePath(kind: MediaKind, value: string): boolean {
  try {
    return mediaPathCandidates(kind, value).length > 0;
  } catch {
    return false;
  }
}

export async function askPath(kind: MediaKind, now: Date): Promise<string | undefined> {
  const stamp = now.toISOString().slice(0, 19).replaceAll(/[-:]/gu, '').replace('T', '-');
  const extension = DEFAULT_EXTENSION[kind];
  const text = await vscode.window.showInputBox({
    prompt: vscode.l10n.t('Where to save it, inside the workspace'),
    value: `media/${kind}-${stamp}${extension}`,
    ignoreFocusOut: true,
    validateInput: (value) =>
      isUsablePath(kind, value)
        ? undefined
        : vscode.l10n.t('Enter a file path inside the workspace that ends in {0}.', extension),
  });
  return text?.trim();
}

/** The last question before the plan is used. It names everything that will be asked for. */
export async function confirmMedia(request: MediaCreationRequest, path: string): Promise<boolean> {
  const { model, seconds, shape } = request;
  const create = vscode.l10n.t('Create');
  const detail = [
    vscode.l10n.t('Model: {0}', model.id),
    ...(seconds === undefined ? [] : [vscode.l10n.t('Length: {0} seconds', String(seconds))]),
    ...(shape === undefined ? [] : [vscode.l10n.t('Shape: {0}', mediaShapeText(shape))]),
    vscode.l10n.t('File: {0}', path),
    vscode.l10n.t('This uses your ClawAI plan.'),
  ].join('\n');
  const choice = await vscode.window.showWarningMessage(
    mediaConfirmQuestion(model.kind, model),
    { modal: true, detail },
    create,
  );
  return choice === create;
}
