import { readFile } from 'node:fs/promises';
import path from 'node:path';

import * as vscode from 'vscode';

import { redactText } from '../core/redaction';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import { mayCompleteFile } from './inline-completion-file-guard';

import type { CheckedFile } from './checked-files.types';
import type { FeatureHost } from './feature-host.types';

const IGNORE_FILE = '.clawai/ignore';
const MAX_FILE_BYTES = 512_000;

/** A missing ignore file is no rule; one that cannot be read stops the work. */
async function ignoreRules(folder: string): Promise<readonly string[]> {
  try {
    const text = await readFile(path.join(folder, IGNORE_FILE), 'utf8');
    return text
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return [];
    throw new Error(vscode.l10n.t('The .clawai/ignore file could not be read.'), { cause: error });
  }
}

/**
 * The files of the selected folder that may be sent to a model, each read once.
 *
 * A path is looked at only after the shared file guard agreed: inside the folder even through
 * links, not secret-looking, not excluded and not ignored by git. A name that fails, or does not
 * exist, is simply not there. One instance serves one question, so it never shows an old text.
 */
export class CheckedFiles {
  private readonly files = new Map<string, Promise<CheckedFile | undefined>>();

  private constructor(
    readonly folder: vscode.Uri,
    private readonly excludes: readonly string[],
  ) {}

  static async open(
    host: Pick<FeatureHost, 'configuration' | 'workspaceScope'>,
  ): Promise<CheckedFiles> {
    const folder = host.workspaceScope.selectedFolder().uri;
    if (folder.scheme !== 'file') {
      throw new Error(vscode.l10n.t('This works only in a folder on disk.'));
    }
    const rules = await ignoreRules(folder.fsPath);
    return new CheckedFiles(folder, [...host.configuration.read().exclude, ...rules]);
  }

  mayRead(relativePath: string): Promise<boolean> {
    if (!isSafeRelativeWorkspacePath(relativePath)) return Promise.resolve(false);
    return mayCompleteFile(this.folder.fsPath, this.uriOf(relativePath).fsPath, this.excludes);
  }

  read(relativePath: string): Promise<CheckedFile | undefined> {
    const known = this.files.get(relativePath);
    if (known !== undefined) return known;
    const reading = this.load(relativePath);
    this.files.set(relativePath, reading);
    return reading;
  }

  private uriOf(relativePath: string): vscode.Uri {
    return vscode.Uri.joinPath(this.folder, ...relativePath.split('/'));
  }

  private async load(relativePath: string): Promise<CheckedFile | undefined> {
    if (!(await this.mayRead(relativePath))) return undefined;
    const uri = this.uriOf(relativePath);
    const text = await textOf(uri);
    if (text === undefined) return undefined;
    const lines = text.split(/\r?\n/u);
    // Masked as a whole, because a key needs both of its ends to be seen. Masking that moves the
    // lines would point every link at the wrong place, so such a file is left out.
    const masked = redactText(lines.join('\n')).split('\n');
    return masked.length === lines.length ? { path: relativePath, uri, lines: masked } : undefined;
  }
}

/** The open document wins, because its line numbers are the ones a click lands on. */
async function textOf(uri: vscode.Uri): Promise<string | undefined> {
  const open = vscode.workspace.textDocuments.find(
    (document) => document.uri.toString() === uri.toString(),
  );
  try {
    if (open !== undefined) {
      const text = open.getText();
      return text.length > MAX_FILE_BYTES ? undefined : text;
    }
    const stat = await vscode.workspace.fs.stat(uri);
    if ((stat.type & vscode.FileType.File) === 0 || stat.size > MAX_FILE_BYTES) return undefined;
    const bytes = await vscode.workspace.fs.readFile(uri);
    return bytes.includes(0) ? undefined : new TextDecoder().decode(bytes);
  } catch {
    return undefined;
  }
}
