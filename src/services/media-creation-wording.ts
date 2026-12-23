import * as vscode from 'vscode';

import { agentOperationErrorMessage } from '../backend/backend-error-message';
import { MediaCreationError } from '../backend/media-creation-error';

import type { MediaKind, MediaModel, MediaShape } from '../core/media-creation.types';

export function mediaShapeText(shape: MediaShape): string {
  if (shape === 'square') return vscode.l10n.t('Square');
  return shape === 'portrait' ? vscode.l10n.t('Portrait') : vscode.l10n.t('Landscape');
}

export function mediaConfirmQuestion(kind: MediaKind, model: MediaModel): string {
  if (kind === 'image') return vscode.l10n.t('Create an image with {0}?', model.displayName);
  return kind === 'audio'
    ? vscode.l10n.t('Create an audio clip with {0}?', model.displayName)
    : vscode.l10n.t('Create a video with {0}?', model.displayName);
}

function stoppedText(error: MediaCreationError): string {
  if (error.server === 'finished') {
    return vscode.l10n.t(
      'Stopped. ClawAI had already finished it, so your plan may have been used.',
    );
  }
  return error.server === 'unknown'
    ? vscode.l10n.t(
        'Stopped here, but ClawAI could not be told. It may still finish and use your plan.',
      )
    : vscode.l10n.t('Stopped, here and on ClawAI.');
}

function timedOutText(error: MediaCreationError): string {
  return error.server === 'unknown'
    ? vscode.l10n.t(
        'This took too long, and ClawAI could not be told to stop. It may still finish.',
      )
    : vscode.l10n.t('This took too long and was stopped. Nothing was saved.');
}

/** Why there is no file, in the user's language. The server's own words follow a refusal. */
export function mediaErrorText(error: unknown): string {
  if (!(error instanceof MediaCreationError)) return agentOperationErrorMessage(error);
  // A notification turns `[text](address)` into a link; text from a server or a model must not be one.
  const said = (error.serverText ?? '').replaceAll('](', '] (');
  switch (error.code) {
    case 'REFUSED':
      return vscode.l10n.t('ClawAI refused this request for safety reasons. {0}', said).trim();
    case 'PLAN':
      return vscode.l10n.t('Your plan does not cover this right now. {0}', said).trim();
    case 'NOT_MADE':
      return vscode.l10n.t('ClawAI answered but made no file. {0}', said).trim();
    case 'CANCELLED':
      return stoppedText(error);
    case 'TIMED_OUT':
      return timedOutText(error);
    case 'BAD_FILE':
      return vscode.l10n.t('What ClawAI sent back is not a usable file, so it was not saved.');
    case 'ZERO_RETENTION':
      return vscode.l10n.t(
        'Zero data retention is on. ClawAI has to store a file to create one, so this is not available.',
      );
    case 'SAVE_FAILED':
      return vscode.l10n.t(
        'It was made and is in your ClawAI account, but it could not be saved here. Do not create it again: that would use your plan again.',
      );
    case 'SIGNED_OUT':
      return vscode.l10n.t('Sign in to ClawAI first.');
    default:
      return vscode.l10n.t('ClawAI could not create this file. {0}', said).trim();
  }
}
