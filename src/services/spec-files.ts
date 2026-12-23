import * as vscode from 'vscode';

import { parseEditPlan } from '../core/edit-plan';
import { isSpecName, normalizeSpecText, specPath } from '../core/spec-document';
import {
  SPEC_FILE_MAX_CHARACTERS,
  SPEC_STEPS,
  SPECS_DIRECTORY,
} from '../core/spec-document.constants';

import type { SpecStep, SpecTexts } from '../core/spec-document.types';
import type { FeatureHost } from './feature-host.types';
import type { SpecFilesPort, SpecKey } from './spec-service.types';

/** More than a person keeps in one repository; a hostile one could hold any number. */
const MAX_LISTED_SPECS = 100;
/** Four bytes is the longest one character can be in UTF-8. */
const MAX_FILE_BYTES = SPEC_FILE_MAX_CHARACTERS * 4;

type SpecFilesHost = Pick<FeatureHost, 'safeEdits' | 'studio' | 'workspaceScope'>;

function isMissing(error: unknown): boolean {
  return error instanceof vscode.FileSystemError && error.code === 'FileNotFound';
}

/** The files of a spec: read through the workspace guards, written only through the edit review. */
export class SpecFiles implements SpecFilesPort {
  constructor(private readonly host: SpecFilesHost) {}

  /** Read without choosing: the Specs view must not pin a folder by being open. */
  folderKey(): string | undefined {
    return vscode.workspace.isTrusted
      ? this.host.workspaceScope.snapshot().selectedFolderKey
      : undefined;
  }

  /** The folder on disk, for the programs that run in it. */
  rootPath(folderKey: string): string {
    return this.host.studio.files.workspaceRootUri(folderKey).fsPath;
  }

  async names(folderKey: string): Promise<readonly string[]> {
    const directory = vscode.Uri.joinPath(
      this.host.studio.files.workspaceRootUri(folderKey),
      ...SPECS_DIRECTORY.split('/'),
    );
    try {
      const entries = await vscode.workspace.fs.readDirectory(directory);
      return entries
        .filter(([name, type]) => type === vscode.FileType.Directory && isSpecName(name))
        .map(([name]) => name)
        .sort((left, right) => left.localeCompare(right))
        .slice(0, MAX_LISTED_SPECS);
    } catch (error: unknown) {
      if (isMissing(error)) return [];
      throw error;
    }
  }

  async read(key: SpecKey): Promise<SpecTexts> {
    const [requirements, design, tasks] = await Promise.all([
      this.readStep(key, 'requirements'),
      this.readStep(key, 'design'),
      this.readStep(key, 'tasks'),
    ]);
    return { requirements, design, tasks };
  }

  save(key: SpecKey): Promise<void> {
    return this.host.studio.files.saveIfDirty(
      SPEC_STEPS.map((step) => ({ rootKey: key.folderKey, path: specPath(key.name, step) })),
    );
  }

  async write(
    key: SpecKey,
    step: SpecStep,
    text: string,
    summary: string,
    signal: AbortSignal,
  ): Promise<string | undefined> {
    // The edit service writes in the selected folder, which may have changed during a run.
    if (this.folderKey() !== key.folderKey) {
      throw new Error(vscode.l10n.t('The selected workspace folder is no longer available.'));
    }
    const path = specPath(key.name, step);
    const operation = (await this.exists(key, step)) ? 'update' : 'create';
    const plan = parseEditPlan({ summary, files: [{ path, operation, content: text }] });
    const result = await this.host.safeEdits.previewAndApply(plan, signal);
    if (!result.applied) return undefined;
    // An update changes the editor's copy only; the task and its team read the disk.
    await this.save(key);
    return result.plan?.files[0]?.content ?? text;
  }

  /** The ordinary editor, so the user can change the file where they read it. */
  async show(key: SpecKey, step: SpecStep, line?: number): Promise<void> {
    const uri = await this.uri(key, step);
    const position = line === undefined ? undefined : new vscode.Position(line, 0);
    await vscode.window.showTextDocument(uri, {
      preview: false,
      ...(position === undefined ? {} : { selection: new vscode.Range(position, position) }),
    });
  }

  private uri(key: SpecKey, step: SpecStep): Promise<vscode.Uri> {
    return this.host.studio.files.uriFor(key.folderKey, specPath(key.name, step), 'read');
  }

  private async exists(key: SpecKey, step: SpecStep): Promise<boolean> {
    try {
      await vscode.workspace.fs.stat(await this.uri(key, step));
      return true;
    } catch (error: unknown) {
      if (isMissing(error)) return false;
      throw error;
    }
  }

  private async readStep(key: SpecKey, step: SpecStep): Promise<string | undefined> {
    const path = specPath(key.name, step);
    const unreadable = (): Error =>
      new Error(vscode.l10n.t('{0} is too long or is not an ordinary text file.', path));
    try {
      const { size, type } = await vscode.workspace.fs.stat(await this.uri(key, step));
      // A link could show another file, such as one with secrets, under this name.
      if (type !== vscode.FileType.File || size > MAX_FILE_BYTES) throw unreadable();
    } catch (error: unknown) {
      if (isMissing(error)) return undefined;
      throw error;
    }
    const file = await this.host.studio.files.snapshot({
      kind: 'update',
      rootKey: key.folderKey,
      path,
      content: '',
      beforeHash: null,
    });
    if (file.kind === 'missing') return undefined;
    const text = file.text === undefined ? undefined : normalizeSpecText(file.text);
    if (file.text === undefined || (text ?? '').length > SPEC_FILE_MAX_CHARACTERS) {
      throw unreadable();
    }
    return text;
  }
}
