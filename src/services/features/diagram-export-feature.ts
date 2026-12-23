import * as path from 'node:path';

import * as vscode from 'vscode';

import { readMermaid } from '../../core/diagrams/diagram-mermaid-reader';
import { buildDiagramPrompt, parseDiagramAnswer } from '../../core/diagrams/diagram-prompt';
import { mermaidSources } from '../../core/diagrams/diagram-sources';
import { withFailureNotice } from '../command-failure-notice';
import { saveDiagram } from '../diagram-save';
import { readDiagramSubject } from '../diagram-subject';

import type { DiagramGraph } from '../../core/diagrams/diagram-model.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

const MERMAID_FILE = /\.(?:mmd|mermaid)$/iu;
const DEFAULT_NAME = 'diagram';

function notify(message: string): void {
  void vscode.window.showInformationMessage(message);
}

function baseNameOf(filePath: string): string {
  return path.posix.basename(filePath).replace(/(?!^)\.[^.]*$/u, '') || DEFAULT_NAME;
}

/** The selection, else the open file, else the clipboard: where a chat diagram was copied to. */
async function mermaidAtHand(): Promise<{ sources: readonly string[]; name: string }> {
  const editor = vscode.window.activeTextEditor;
  if (editor !== undefined) {
    const file = editor.document.uri.path;
    const text = editor.document.getText(editor.selection.isEmpty ? undefined : editor.selection);
    const sources = mermaidSources(text, MERMAID_FILE.test(file));
    if (sources.length > 0) return { sources, name: baseNameOf(file) };
  }
  return { sources: mermaidSources(await vscode.env.clipboard.readText()), name: DEFAULT_NAME };
}

async function pickSource(sources: readonly string[]): Promise<string | undefined> {
  if (sources.length < 2) return sources[0];
  const picked = await vscode.window.showQuickPick(
    sources.map((source, index) => ({
      label: vscode.l10n.t('Diagram {0}', String(index + 1)),
      detail: source.trim().split('\n').slice(0, 3).join(' '),
      source,
    })),
    { placeHolder: vscode.l10n.t('Which diagram should be saved?') },
  );
  return picked?.source;
}

function graphOf(source: string): DiagramGraph {
  try {
    return readMermaid(source);
  } catch {
    throw new Error(
      vscode.l10n.t(
        'This Mermaid diagram cannot be converted. Only flowcharts with the usual shapes, arrows and subgraphs can be read.',
      ),
    );
  }
}

async function saveDiagramAs(host: FeatureHost): Promise<void> {
  const { sources, name } = await mermaidAtHand();
  if (sources.length === 0) {
    notify(
      vscode.l10n.t(
        'No Mermaid diagram found. Open or select one, or copy it from the chat, then try again.',
      ),
    );
    return;
  }
  const source = await pickSource(sources);
  if (source !== undefined) await saveDiagram(host, graphOf(source), name);
}

async function draw(
  host: FeatureHost,
  uri: vscode.Uri,
  signal: AbortSignal,
): Promise<DiagramGraph | undefined> {
  const { subject, partial } = await readDiagramSubject(host, uri, signal);
  signal.throwIfAborted();
  if (subject.files.length === 0) {
    notify(vscode.l10n.t('There is nothing here ClawAI may read and draw.'));
    return undefined;
  }
  const answer = await host.models.ask(
    { title: 'Draw a diagram', prompt: buildDiagramPrompt(subject) },
    signal,
  );
  signal.throwIfAborted();
  const graph = parseDiagramAnswer(answer);
  if (graph === undefined) {
    throw new Error(
      vscode.l10n.t('The model did not answer with a usable diagram. Nothing was saved.'),
    );
  }
  if (partial) {
    notify(
      vscode.l10n.t(
        'This folder is large, so the diagram covers only {0} of its files.',
        String(subject.files.length),
      ),
    );
  }
  return graph;
}

/** Undefined when there is nothing to draw or the person cancelled. */
async function drawWithProgress(
  host: FeatureHost,
  uri: vscode.Uri,
): Promise<DiagramGraph | undefined> {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: vscode.l10n.t('Drawing a diagram'),
      cancellable: true,
    },
    async (_progress, token) => {
      const abort = new AbortController();
      const cancelled = token.onCancellationRequested(() => {
        abort.abort();
      });
      if (token.isCancellationRequested) abort.abort();
      try {
        return await draw(host, uri, abort.signal);
      } catch (error: unknown) {
        if (abort.signal.aborted) return undefined;
        throw error;
      } finally {
        cancelled.dispose();
      }
    },
  );
}

async function drawDiagram(host: FeatureHost, target: unknown): Promise<void> {
  const uri = target instanceof vscode.Uri ? target : vscode.window.activeTextEditor?.document.uri;
  if (uri === undefined) {
    notify(vscode.l10n.t('Open a file, or right-click a file or folder in the Explorer.'));
    return;
  }
  const graph = await drawWithProgress(host, uri);
  if (graph !== undefined) await saveDiagram(host, graph, baseNameOf(uri.path));
}

function registerTrusted(
  command: string,
  run: (target: unknown) => Promise<void>,
): vscode.Disposable {
  return vscode.commands.registerCommand(command, async (target: unknown) => {
    if (!vscode.workspace.isTrusted) {
      notify(vscode.l10n.t('Diagrams need a trusted workspace.'));
      return;
    }
    await withFailureNotice(() => run(target));
  });
}

/** `clawAI.saveDiagramAs` converts a Mermaid flowchart; `clawAI.drawDiagram` asks the model for one. */
export const registerDiagramExport: RegisterFeature = (host) => [
  registerTrusted('clawAI.saveDiagramAs', () => saveDiagramAs(host)),
  registerTrusted('clawAI.drawDiagram', (target) => drawDiagram(host, target)),
];
