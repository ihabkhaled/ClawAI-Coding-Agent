import * as vscode from 'vscode';

import { placeLabel } from '../../core/code-map-view';
import { contentDigest } from '../../core/context-freshness';
import {
  parseSymbolClaims,
  symbolFollowUpPrompt,
  symbolPrompt,
} from '../../core/symbol-explanation';
import {
  SYMBOL_CACHE_ENTRIES,
  SYMBOL_MAX_NAME_CHARACTERS,
  SYMBOL_TOPICS,
} from '../../core/symbol-explanation.constants';
import { withCancellableProgress } from '../cancellable-progress';
import { CheckedFiles } from '../checked-files';
import { CodePagePanels } from '../code-page-panels';
import { withFailureNotice } from '../command-failure-notice';
import { collectSymbolEvidence } from '../symbol-evidence-collector';

import type { CodePageItem } from '../../core/code-page.types';
import type { SymbolClaim, SymbolEvidence, SymbolTopic } from '../../core/symbol-explanation.types';
import type { CodePageContent } from '../code-page-panels.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type { CollectedSymbol } from '../symbol-evidence-collector.types';

const MAX_FOLLOW_UP_CHARACTERS = 2_000;

/** Answers of this window, in memory only. */
type ClaimCache = Map<string, readonly SymbolClaim[]>;

function nameAt(editor: vscode.TextEditor): string | undefined {
  const { document, selection } = editor;
  const word = document.getWordRangeAtPosition(selection.active);
  const name = document.getText(word ?? selection).trim();
  if (name === '') return undefined;
  return (name.split(/\r?\n/u)[0] ?? '').slice(0, SYMBOL_MAX_NAME_CHARACTERS);
}

/** The prompt holds every line that was read, so a changed file or model asks again. */
function cacheKey(host: FeatureHost, prompt: string): string {
  const { user, routingMode, selectedModel } = host.state.snapshot;
  return JSON.stringify([user?.id ?? '', routingMode, selectedModel, contentDigest(prompt)]);
}

async function claimsFor(
  host: FeatureHost,
  cache: ClaimCache,
  evidence: SymbolEvidence,
  signal: AbortSignal,
): Promise<readonly SymbolClaim[]> {
  const prompt = symbolPrompt(evidence, vscode.env.language);
  const key = cacheKey(host, prompt);
  const known = cache.get(key);
  if (known !== undefined) return known;
  const answer = await host.models.ask({ title: vscode.l10n.t('Explain symbol'), prompt }, signal);
  const claims = parseSymbolClaims(answer, evidence.places);
  const oldest = cache.keys().next().value;
  if (cache.size >= SYMBOL_CACHE_ENTRIES && oldest !== undefined) cache.delete(oldest);
  cache.set(key, claims);
  return claims;
}

function topicHeading(topic: SymbolTopic): string {
  switch (topic) {
    case 'purpose':
      return vscode.l10n.t('What it does');
    case 'usage':
      return vscode.l10n.t('Who uses it');
    case 'watch':
      return vscode.l10n.t('What to watch for');
  }
}

function notesFor(evidence: SymbolEvidence): readonly string[] {
  return [
    vscode.l10n.t(
      'Every link opens a line that was read. A model wrote the text, so it can be wrong; a claim it tied to no line is marked.',
    ),
    evidence.languageService
      ? vscode.l10n.t(
          'The language service reported {0} caller(s) and {1} reference(s). {2} place(s) were read.',
          String(evidence.callersFound),
          String(evidence.usesFound),
          String(evidence.places.length),
        )
      : vscode.l10n.t(
          'No language service answered for this file, so only the selected text or the lines around the cursor were used. Callers and uses are unknown.',
        ),
    ...(evidence.withheld === 0
      ? []
      : [
          vscode.l10n.t(
            '{0} place(s) were not read: outside the folder, excluded, ignored, too large or possibly holding secrets.',
            String(evidence.withheld),
          ),
        ]),
  ];
}

/** Starts an ordinary conversation, because a follow-up may need the agent's tools. */
async function continueInChat(
  host: FeatureHost,
  evidence: SymbolEvidence,
  claims: readonly SymbolClaim[],
): Promise<void> {
  const question = await vscode.window.showInputBox({
    title: vscode.l10n.t('Continue in Chat'),
    prompt: vscode.l10n.t('What do you want to know about {0}?', evidence.name),
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.length > MAX_FOLLOW_UP_CHARACTERS
        ? vscode.l10n.t('Keep the question under {0} characters.', String(MAX_FOLLOW_UP_CHARACTERS))
        : undefined,
  });
  if (question === undefined || question.trim() === '') return;
  const sessionId = await host.coordinator.openChat();
  // No context mode: the others would attach files that the model's text happens to name.
  await host.coordinator.runAgent({
    content: symbolFollowUpPrompt(evidence, claims, question),
    contextMode: 'none',
    ...(sessionId === undefined ? {} : { sessionId }),
  });
}

function pageFor(
  host: FeatureHost,
  { evidence, uris }: CollectedSymbol,
  claims: readonly SymbolClaim[],
): CodePageContent {
  const { places } = evidence;
  const targets = places.flatMap(({ id, line }) => {
    const uri = uris.get(id);
    return uri === undefined ? [] : [{ uri, line }];
  });
  const linksTo = (ids: readonly string[]): CodePageItem['links'] =>
    places.flatMap((place, index) =>
      ids.includes(place.id) ? [{ index, label: placeLabel(place) }] : [],
    );
  const claimItem = ({ text, places: cited }: SymbolClaim): CodePageItem => ({
    text,
    links: linksTo(cited),
    ...(cited.length === 0 ? { mark: vscode.l10n.t('No checked place') } : {}),
  });
  return {
    page: {
      title: evidence.name,
      notes: notesFor(evidence),
      sections: [
        ...SYMBOL_TOPICS.map((topic) => ({
          heading: topicHeading(topic),
          ordered: false,
          items: claims.filter((claim) => claim.topic === topic).map(claimItem),
        })).filter(({ items }) => items.length > 0),
        {
          heading: vscode.l10n.t('Places sent to the model'),
          ordered: false,
          items: places.map(({ id }) => ({ text: '', links: linksTo([id]) })),
        },
      ],
    },
    targets,
    actions: [
      {
        label: vscode.l10n.t('Continue in Chat'),
        run: () => continueInChat(host, evidence, claims),
      },
    ],
  };
}

async function explainSymbol(
  host: FeatureHost,
  panels: CodePagePanels,
  cache: ClaimCache,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!vscode.workspace.isTrusted) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Explaining a symbol needs a trusted workspace.'),
    );
    return;
  }
  const name = editor === undefined ? undefined : nameAt(editor);
  if (editor === undefined || name === undefined) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Put the cursor on a name in a file, then try again.'),
    );
    return;
  }
  const { document, selection } = editor;
  const scope = host.workspaceScope;
  const relativePath = (uri: vscode.Uri): string | undefined =>
    scope.owns(uri) ? scope.relativePath(uri) : undefined;
  const files = await CheckedFiles.open(host);
  const asked = relativePath(document.uri);
  if (asked === undefined || (await files.read(asked)) === undefined) {
    throw new Error(
      vscode.l10n.t(
        'This file is not sent to a model: it is outside the selected folder, excluded, ignored, too large or possibly holds secrets.',
      ),
    );
  }
  const explained = await withCancellableProgress(
    vscode.l10n.t('Explaining {0}', name),
    async (signal) => {
      const symbol = await collectSymbolEvidence({
        document,
        position: selection.active,
        selection,
        name,
        files,
        relativePath,
        signal,
      });
      return { symbol, claims: await claimsFor(host, cache, symbol.evidence, signal) };
    },
  );
  if (explained !== undefined) panels.show(pageFor(host, explained.symbol, explained.claims));
}

/** "Explain this symbol": what a name does and who uses it, with links that were checked. */
export const registerSymbolExplainer: RegisterFeature = (host) => {
  const panels = new CodePagePanels();
  const cache: ClaimCache = new Map();
  return [
    panels,
    vscode.commands.registerCommand('clawAI.explainSymbol', () =>
      withFailureNotice(() => explainSymbol(host, panels, cache)),
    ),
  ];
};
