import * as vscode from 'vscode';

import {
  codeMapGraph,
  codeMapMarkdown,
  codeMapPicture,
  nextSteps,
  placeLabel,
} from '../../core/code-map-view';
import { CODE_MAP_MAX_QUESTION_CHARACTERS } from '../../core/code-map.constants';
import { writeSvg } from '../../core/diagrams/diagram-write-svg';
import { editorPrivateGuard } from '../../infrastructure/vscode-private-files';
import {
  WORKSPACE_SCAN_EXCLUDE_GLOB,
  WORKSPACE_SCAN_MAX_RESULTS,
} from '../../infrastructure/workspace-scan.constants';
import { withCancellableProgress } from '../cancellable-progress';
import { CheckedFiles } from '../checked-files';
import { drawCodeMap } from '../code-map-service';
import { CodePagePanels } from '../code-page-panels';
import { withFailureNotice } from '../command-failure-notice';

import type { CodeMap } from '../../core/code-map.types';
import type { CodePageItem } from '../../core/code-page.types';
import type { DrawnCodeMap } from '../code-map-service.types';
import type { CodePageContent } from '../code-page-panels.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

async function askQuestion(): Promise<string | undefined> {
  const question = await vscode.window.showInputBox({
    title: vscode.l10n.t('Code map'),
    prompt: vscode.l10n.t(
      'What should the map explain? ClawAI sends file names and parts of the matching files to your model, in two requests.',
    ),
    placeHolder: vscode.l10n.t('How does sign-in work?'),
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.length > CODE_MAP_MAX_QUESTION_CHARACTERS
        ? vscode.l10n.t(
            'Keep the question under {0} characters.',
            String(CODE_MAP_MAX_QUESTION_CHARACTERS),
          )
        : undefined,
  });
  const trimmed = question?.trim();
  return trimmed === '' ? undefined : trimmed;
}

async function listFiles(host: FeatureHost, folder: vscode.Uri): Promise<readonly string[]> {
  const uris = await vscode.workspace.findFiles(
    new vscode.RelativePattern(folder, '**/*'),
    WORKSPACE_SCAN_EXCLUDE_GLOB,
    WORKSPACE_SCAN_MAX_RESULTS,
  );
  const guard = editorPrivateGuard(folder);
  return uris
    .filter((uri) => host.workspaceScope.owns(uri))
    .map((uri) => host.workspaceScope.relativePath(uri))
    .filter((path) => guard.exclusionOf(path) === undefined);
}

function notesFor(map: CodeMap): readonly string[] {
  return [
    vscode.l10n.t(
      'Each step opens a line that was found in your files. A model wrote the explanations and the order, so they can be wrong.',
    ),
    ...(map.dropped === 0
      ? []
      : [
          vscode.l10n.t(
            '{0} step(s) were left out because the place the model named was not found.',
            String(map.dropped),
          ),
        ]),
  ];
}

function stepItem(map: CodeMap, index: number): CodePageItem[] {
  const step = map.steps[index];
  if (step === undefined) return [];
  const next = nextSteps(map, index);
  const detail = [step.detail, next === '' ? '' : vscode.l10n.t('Next: {0}', next)]
    .filter((part) => part !== '')
    .join(' ');
  return [
    {
      text: step.title,
      ...(detail === '' ? {} : { detail }),
      links: [{ index, label: placeLabel(step) }],
    },
  ];
}

/** An unsaved document: the user decides whether and where it is kept. */
async function openCopy(language: string, content: string): Promise<void> {
  const document = await vscode.workspace.openTextDocument({ language, content });
  await vscode.window.showTextDocument(document, { preview: false });
}

function pageFor({ map, sent }: DrawnCodeMap, folder: vscode.Uri): CodePageContent {
  const notes = notesFor(map);
  return {
    page: {
      title: map.title,
      notes,
      picture: codeMapPicture(map),
      sections: [
        {
          heading: vscode.l10n.t('Steps'),
          ordered: true,
          items: map.steps.flatMap((_step, index) => stepItem(map, index)),
        },
        {
          heading: vscode.l10n.t('Files sent to the model'),
          ordered: false,
          items: sent.map(({ path }, index) => ({
            text: '',
            links: [{ index: map.steps.length + index, label: path }],
          })),
        },
      ],
    },
    // The same order as the numbers above: the steps, then the files.
    targets: [
      ...map.steps.map(({ path, line }) => ({
        uri: vscode.Uri.joinPath(folder, ...path.split('/')),
        line,
      })),
      ...sent.map(({ uri }) => ({ uri, line: 1 })),
    ],
    actions: [
      {
        label: vscode.l10n.t('Open as Markdown'),
        run: () => openCopy('markdown', codeMapMarkdown(map, notes)),
      },
      {
        label: vscode.l10n.t('Open as SVG'),
        run: () => openCopy('xml', writeSvg(codeMapGraph(map))),
      },
    ],
  };
}

async function showCodeMap(host: FeatureHost, panels: CodePagePanels): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('A code map needs a trusted workspace.'),
    );
    return;
  }
  const files = await CheckedFiles.open(host);
  const question = await askQuestion();
  if (question === undefined) return;
  const drawn = await withCancellableProgress(vscode.l10n.t('Code map'), (signal, report) =>
    drawCodeMap(
      {
        models: host.models,
        files,
        listFiles: () => listFiles(host, files.folder),
        language: vscode.env.language,
        report,
      },
      question,
      signal,
    ),
  );
  if (drawn !== undefined) panels.show(pageFor(drawn, files.folder));
}

/** "Code map": a question about the code, answered as a picture whose steps open the code. */
export const registerCodeMap: RegisterFeature = (host) => {
  const panels = new CodePagePanels();
  return [
    panels,
    vscode.commands.registerCommand('clawAI.codeMap', () =>
      withFailureNotice(() => showCodeMap(host, panels)),
    ),
  ];
};
