import * as vscode from 'vscode';

import { contentHash } from '../core/file-transaction';

import { MAX_READ_PROBLEMS, MAX_SILENT_WAITS, PROBLEMS_QUIET_MS } from './after-edit.constants';
import { openQuietly, targetUri } from './vscode-quiet-document';
import { diagnosticCode } from './vscode-workspace-diagnostics';

import type {
  AfterEditTarget,
  EditorProblem,
  ProblemReading,
} from '../core/after-edit-checks.types';
import type { EditorProblemsPort } from '../services/after-edit-service.types';

function errorsOf(document: vscode.TextDocument): EditorProblem[] {
  return vscode.languages
    .getDiagnostics(document.uri)
    .filter((diagnostic) => diagnostic.severity === vscode.DiagnosticSeverity.Error)
    .slice(0, MAX_READ_PROBLEMS)
    .map((diagnostic) => {
      const { line, character } = diagnostic.range.start;
      const code = diagnosticCode(diagnostic.code);
      return {
        line: line + 1,
        column: character + 1,
        ...(diagnostic.source === undefined ? {} : { source: diagnostic.source }),
        ...(code === undefined ? {} : { code }),
        message: diagnostic.message,
        lineText: line < document.lineCount ? document.lineAt(line).text : '',
      };
    });
}

function hasTab(uri: vscode.Uri): boolean {
  return vscode.window.tabGroups.all.some((group) =>
    group.tabs.some(
      (tab) =>
        tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === uri.toString(),
    ),
  );
}

/** Some language servers, TypeScript's among them, only check files that are open in a tab. */
function audienceOf(document: vscode.TextDocument): string {
  return `${document.languageId}:${hasTab(document.uri) ? 'tab' : 'background'}`;
}

/**
 * The errors of one file, once the editor has reported on its current text.
 *
 * VS Code has no "finished checking" signal. What it has is an event each time
 * a checker reports, so a file counts as checked when a report arrived after its
 * last change and then none came for a moment. No report is "not checked": an
 * empty list alone cannot be told from a server that has not started.
 */
export class VscodeEditorProblems implements EditorProblemsPort, vscode.Disposable {
  /** When the current text of an open file was last reported on. */
  private readonly reported = new Map<string, number>();
  private readonly silentWaits = new Map<string, number>();
  private readonly waiting = new Set<() => void>();
  private readonly subscriptions: vscode.Disposable[];

  constructor() {
    for (const document of vscode.workspace.textDocuments) {
      if (vscode.languages.getDiagnostics(document.uri).length > 0) this.noteReport(document);
    }
    this.subscriptions = [
      vscode.languages.onDidChangeDiagnostics((event) => {
        this.onReports(event.uris);
      }),
      vscode.workspace.onDidChangeTextDocument((event) => {
        // Saving also raises this event, with no changes in it.
        if (event.contentChanges.length > 0) this.reported.delete(event.document.uri.toString());
      }),
      vscode.workspace.onDidCloseTextDocument((document) => {
        this.reported.delete(document.uri.toString());
      }),
    ];
  }

  async read(
    target: AfterEditTarget,
    limitMs: number,
    signal?: AbortSignal,
  ): Promise<ProblemReading> {
    const document = await openQuietly(targetUri(target));
    if (document === undefined) return { checked: false, problems: [] };
    const audience = audienceOf(document);
    const misses = this.silentWaits.get(audience) ?? 0;
    const limit = misses >= MAX_SILENT_WAITS ? 0 : limitMs;
    const checked = await this.settles(document.uri.toString(), limit, signal);
    const textHash = contentHash(document.getText());
    if (checked) return { checked, problems: errorsOf(document), textHash };
    const isSilent = !this.reported.has(document.uri.toString());
    if (isSilent && signal?.aborted !== true) this.silentWaits.set(audience, misses + 1);
    return { checked, problems: [], textHash };
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose();
    this.wake();
  }

  private onReports(uris: readonly vscode.Uri[]): void {
    const changed = new Set(uris.map((uri) => uri.toString()));
    for (const document of vscode.workspace.textDocuments) {
      if (changed.has(document.uri.toString())) this.noteReport(document);
    }
    this.wake();
  }

  private noteReport(document: vscode.TextDocument): void {
    this.reported.set(document.uri.toString(), Date.now());
    this.silentWaits.delete(audienceOf(document));
  }

  private wake(): void {
    for (const resume of [...this.waiting]) resume();
  }

  /** Whether the file was reported on and then left alone, within the limit. */
  private async settles(uri: string, limitMs: number, signal?: AbortSignal): Promise<boolean> {
    const deadline = Date.now() + limitMs;
    for (;;) {
      const now = Date.now();
      const last = this.reported.get(uri);
      const quietAt = last === undefined ? Number.POSITIVE_INFINITY : last + PROBLEMS_QUIET_MS;
      if (now >= quietAt) return true;
      if (now >= deadline || signal?.aborted === true) return false;
      await this.pause(Math.min(quietAt, deadline) - now, signal);
    }
  }

  /** Sleeps until the time is up, a report arrives or the run is cancelled. */
  private pause(milliseconds: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const resume = (): void => {
        clearTimeout(timer);
        this.waiting.delete(resume);
        signal?.removeEventListener('abort', resume);
        resolve();
      };
      const timer = setTimeout(resume, milliseconds);
      this.waiting.add(resume);
      signal?.addEventListener('abort', resume, { once: true });
    });
  }
}
