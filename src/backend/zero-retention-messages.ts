import * as vscode from 'vscode';

import type { ZeroRetentionBlockedFeature } from '../core/zero-retention.types';

/** The translated reason a server-storing feature was refused under zero data retention. */
export function zeroRetentionRefusalMessage(feature: ZeroRetentionBlockedFeature): string {
  if (feature === 'upload') {
    return vscode.l10n.t(
      'Zero data retention is on, so files are not uploaded: an upload is stored on the server.',
    );
  }
  if (feature === 'artifact-publish') {
    return vscode.l10n.t(
      'Zero data retention is on, so nothing is published: a published page is stored on the server.',
    );
  }
  if (feature === 'compare') {
    return vscode.l10n.t(
      'Zero data retention is on, so models are not compared: every answer of a comparison is stored on the server.',
    );
  }
  if (feature === 'file-creation') {
    return vscode.l10n.t(
      'Zero data retention is on, so no file is created: the server keeps the text of every file it creates.',
    );
  }
  if (feature === 'branch') {
    return vscode.l10n.t(
      'Zero data retention is on, so a conversation is not branched: a branch is a second copy stored on the server.',
    );
  }
  return vscode.l10n.t(
    'Zero data retention is on, so this chat cannot be shared: a share is stored on the server.',
  );
}
