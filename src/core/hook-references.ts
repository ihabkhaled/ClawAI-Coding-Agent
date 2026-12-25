import {
  HOOK_OWN_FOLDER,
  HOOK_SCRIPT_EXTENSION,
  HOOK_TOP_FOLDER,
  NPM_SCRIPT_SHORTCUTS,
  PACKAGE_ELSEWHERE_FLAGS,
  PACKAGE_RUNNERS,
} from './hook-references.constants';

import type { HookFileReference, HookReferences } from './hook-references.types';

/** The words of each command on each line that is not a comment. */
function commands(content: string, ownFolder: string): string[][] {
  return content
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .flatMap((line) =>
      line
        .replace(HOOK_OWN_FOLDER, ownFolder)
        .replace(HOOK_TOP_FOLDER, '.')
        .replaceAll(/["']/gu, '')
        .split(/[;&|()[\]{},`]/u),
    )
    .map((command) => command.split(/[\s=<>]+/u).filter((word) => word.length > 0))
    .filter((words) => words.length > 0);
}

/** A word that could be a file in the repository that something runs. */
function namesAScript(word: string, viaNode: boolean): boolean {
  if (word.startsWith('-') || /[$*?:]/u.test(word)) return false;
  if (HOOK_SCRIPT_EXTENSION.test(word)) return true;
  const base = word.slice(word.lastIndexOf('/') + 1);
  return !base.includes('.') && (word.includes('/') || viaNode);
}

/** The package.json script a command starts, if it names one. */
function startedScript(words: readonly string[]): string | undefined {
  const at = words.findIndex((word) => PACKAGE_RUNNERS.has(word));
  if (at === -1) return undefined;
  const rest = words.slice(at + 1);
  if (rest.some((word) => PACKAGE_ELSEWHERE_FLAGS.test(word))) return undefined;
  const [first, second] = rest.filter((word) => !word.startsWith('-'));
  if (first === 'run' || first === 'run-script') return second;
  if (words[at] === 'npm' || words[at] === 'bun') return NPM_SCRIPT_SHORTCUTS.get(first ?? '');
  return first;
}

/**
 * The files, package scripts and hook tools a hook's text names. It reads words,
 * not the shell: a name built from a variable, or named by a script that this
 * one starts, cannot be known.
 */
export function hookReferences(content: string, ownFolder: string): HookReferences {
  const files: HookFileReference[] = [];
  const scripts: string[] = [];
  for (const words of commands(content, ownFolder)) {
    words.forEach((word, index) => {
      const viaNode = words[index - 1] === 'node';
      if (namesAScript(word, viaNode)) files.push({ path: word, viaNode });
    });
    const script = startedScript(words);
    if (script !== undefined) scripts.push(script);
  }
  return {
    files,
    scripts,
    lintStaged: /\blint-staged\b/u.test(content),
    lefthook: /\blefthook\b/u.test(content),
  };
}
