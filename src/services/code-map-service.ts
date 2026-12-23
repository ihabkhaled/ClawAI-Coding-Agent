import * as vscode from 'vscode';

import { focusedExcerpt } from '../core/code-excerpt';
import {
  checkCodeMap,
  codeMapPrompt,
  fileChoicePrompt,
  parseCodeMap,
  parseFileChoice,
  questionWords,
  rankPaths,
} from '../core/code-map';
import {
  CODE_MAP_MAX_CODE_CHARACTERS,
  CODE_MAP_MAX_LISTED_FILES,
  CODE_MAP_MAX_LIST_CHARACTERS,
} from '../core/code-map.constants';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import type { CheckedFile } from './checked-files.types';
import type { CodeMapPorts, DrawnCodeMap } from './code-map-service.types';

const CHECKS_AT_ONCE = 32;

/** The names the model may choose from: likely ones first, each allowed to be read. */
async function offeredFiles(
  ports: CodeMapPorts,
  words: readonly string[],
  signal: AbortSignal,
): Promise<readonly string[]> {
  const found = await ports.listFiles(signal);
  const ranked = rankPaths(
    found.filter((path) => isSafeRelativeWorkspacePath(path) && !/\p{C}/u.test(path)),
    words,
  ).slice(0, CODE_MAP_MAX_LISTED_FILES);
  const offered: string[] = [];
  let used = 0;
  for (let from = 0; from < ranked.length; from += CHECKS_AT_ONCE) {
    signal.throwIfAborted();
    const batch = ranked.slice(from, from + CHECKS_AT_ONCE);
    const allowed = await Promise.all(batch.map((path) => ports.files.mayRead(path)));
    for (const path of batch.filter((_path, index) => allowed[index] === true)) {
      used += path.length + 1;
      if (used > CODE_MAP_MAX_LIST_CHARACTERS) return offered;
      offered.push(path);
    }
  }
  return offered;
}

async function readable(
  ports: CodeMapPorts,
  paths: readonly string[],
): Promise<readonly CheckedFile[]> {
  const files = await Promise.all(paths.map((path) => ports.files.read(path)));
  return files.filter((file) => file !== undefined);
}

/**
 * Draws a map for one question with two model questions: which files matter, then how they fit
 * together. The model has no tools. It sees only files that passed the file guard, and a step it
 * names is kept only when the quoted code really is in that file.
 */
export async function drawCodeMap(
  ports: CodeMapPorts,
  question: string,
  signal: AbortSignal,
): Promise<DrawnCodeMap> {
  const title = vscode.l10n.t('Code map');
  const words = questionWords(question);
  ports.report(vscode.l10n.t('Choosing the files to read'));
  const offered = await offeredFiles(ports, words, signal);
  if (offered.length === 0) {
    throw new Error(vscode.l10n.t('No file in this folder may be read for a code map.'));
  }
  const choice = parseFileChoice(
    await ports.models.ask({ title, prompt: fileChoicePrompt(question, offered) }, signal),
    offered,
    words,
  );
  const sent = await readable(ports, choice.files);
  if (sent.length === 0) {
    throw new Error(vscode.l10n.t('No file in this folder may be read for a code map.'));
  }
  ports.report(vscode.l10n.t('Drawing the map from {0} file(s)', String(sent.length)));
  const room = Math.floor(CODE_MAP_MAX_CODE_CHARACTERS / sent.length);
  const prompt = codeMapPrompt({
    question,
    language: ports.language,
    files: sent.map(({ path, lines }) => ({
      path,
      excerpt: focusedExcerpt(lines, choice.words, room),
    })),
  });
  const draft = parseCodeMap(await ports.models.ask({ title, prompt }, signal));
  if (draft === undefined) {
    throw new Error(
      vscode.l10n.t('The model did not return a usable map. Try again or choose another model.'),
    );
  }
  const map = await checkCodeMap(draft, async (path) => (await ports.files.read(path))?.lines);
  if (map.steps.length === 0) {
    throw new Error(
      vscode.l10n.t(
        'None of the {0} places the model named could be found in your files, so there is no map to show.',
        String(map.dropped),
      ),
    );
  }
  return { map, sent };
}
