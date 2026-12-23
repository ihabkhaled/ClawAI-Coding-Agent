import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import path from 'node:path';

import { memoryDirectories } from '../core/memory-file-discovery';
import { parseScopedRule } from '../core/scoped-rule-scope';
import { isSensitiveWorkspacePath } from '../core/workspace-path-policy';

import {
  CLAWAI_RULE_FOLDER,
  FOLDER_RULE_FILES,
  SCOPED_RULE_FOLDERS,
  SCOPED_RULE_MAX_BYTES,
  SCOPED_RULES_MAX_DEPTH,
  SCOPED_RULES_MAX_ENTRIES,
  SCOPED_RULES_MAX_FILES,
  SCOPED_RULES_MAX_LINKS,
} from './scoped-rules.constants';

import type { ScopedRuleFormat } from '../core/scoped-rule.types';
import type {
  ScopedRuleFile,
  ScopedRuleListing,
  ScopedRuleProblem,
  ScopedRuleSourceFolder,
  ScopedRuleSources,
} from './scoped-rules.types';
import type { Stats } from 'node:fs';

type Resolved =
  | { readonly kind: 'found'; readonly target: string; readonly stats: Stats }
  | { readonly kind: 'missing' }
  | { readonly kind: 'refused' };

function isMissing(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

/** A link target that starts at a drive, a share or the root of the disk. */
function isAbsoluteLink(link: string): boolean {
  return path.isAbsolute(link) || /^(?:[\\/]|[A-Za-z]:)/u.test(link);
}

/**
 * Walks a workspace path one step at a time, following links by hand.
 *
 * `realpath` would first go wherever the link points and only then let us
 * object, and on Windows looking up `\\server\share` already contacts that
 * server. Here an absolute link is refused unread and a `..` past the
 * workspace stops the walk, so nothing outside is ever touched.
 */
function resolveInside(root: string, relative: string): Resolved {
  const waiting = relative.split('/');
  const real: string[] = [];
  let links = 0;
  for (let step = waiting.shift(); step !== undefined; step = waiting.shift()) {
    if (step === '' || step === '.') continue;
    if (step === '..') {
      if (real.pop() === undefined) return { kind: 'refused' };
      continue;
    }
    const target = path.join(root, ...real, step);
    if (!lstatSync(target).isSymbolicLink()) {
      real.push(step);
      continue;
    }
    links += 1;
    const link = readlinkSync(target);
    if (links > SCOPED_RULES_MAX_LINKS || isAbsoluteLink(link)) return { kind: 'refused' };
    waiting.unshift(...link.split(path.sep === '\\' ? /[\\/]/u : '/'));
  }
  // A link inside the workspace may still point at `.env`; a rule merely named after secrets may not.
  if (links > 0 && isSensitiveWorkspacePath(real.join('/'))) return { kind: 'refused' };
  const target = path.join(root, ...real);
  return { kind: 'found', target, stats: lstatSync(target) };
}

function resolve(root: string, relative: string): Resolved {
  try {
    return resolveInside(root, relative);
  } catch (error) {
    return isMissing(error) ? { kind: 'missing' } : { kind: 'refused' };
  }
}

function realRoot(workspace: string): string | undefined {
  try {
    return realpathSync(workspace);
  } catch {
    return undefined;
  }
}

function failed(
  relative: string,
  format: ScopedRuleFormat,
  base: string,
  problem: ScopedRuleProblem,
): ScopedRuleFile {
  return { path: relative, format, base, scope: { kind: 'broken' }, body: '', problem };
}

function isFolder(root: string, relative: string): boolean {
  const found = resolve(root, relative);
  return found.kind === 'found' && found.stats.isDirectory();
}

/** The names in a folder, sorted, or why it cannot be listed. */
function namesIn(root: string, folder: string): readonly string[] | ScopedRuleProblem {
  const found = resolve(root, folder);
  if (found.kind !== 'found') return 'link';
  if (!found.stats.isDirectory()) return 'unreadable';
  try {
    return readdirSync(found.target).sort((left, right) => left.localeCompare(right));
  } catch {
    return 'unreadable';
  }
}

function textOf(target: string, stats: Stats): string | { readonly problem: ScopedRuleProblem } {
  if (!stats.isFile()) return { problem: 'unreadable' };
  if (stats.size > SCOPED_RULE_MAX_BYTES) return { problem: 'too-large' };
  try {
    const bytes = readFileSync(target);
    if (bytes.byteLength > SCOPED_RULE_MAX_BYTES) return { problem: 'too-large' };
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { problem: 'unreadable' };
  }
}

/**
 * The rule files of one workspace, read on first use and kept for one run.
 *
 * Only known places are looked at: the rule folders at the top, and the
 * folders above each file in play. The tree is never walked.
 */
export class ScopedRuleLibrary {
  private readonly root: string | undefined;
  private readonly otherAgents: boolean;
  private readonly folders = new Map<string, readonly ScopedRuleFile[]>();
  private files = 0;
  private entries = 0;

  constructor(workspace: string, sources: ScopedRuleSources) {
    this.root = realRoot(workspace);
    this.otherAgents = sources === 'all';
  }

  /** Whether the workspace has this file. */
  has(relative: string): boolean {
    if (this.root === undefined) return false;
    const found = resolve(this.root, relative);
    return found.kind === 'found' && found.stats.isFile();
  }

  /** The rules of the workspace and of every folder above these files. */
  rulesFor(files: readonly string[]): readonly ScopedRuleFile[] {
    const { root } = this;
    if (root === undefined) return [];
    const folders = new Set(['', ...files.flatMap((file) => memoryDirectories(file))]);
    return [...folders].flatMap((folder) => {
      const known = this.folders.get(folder);
      if (known !== undefined) return known;
      const rules = folder === '' ? this.topRules(root) : this.nestedRules(root, folder);
      this.folders.set(folder, rules);
      return rules;
    });
  }

  private topRules(root: string): readonly ScopedRuleFile[] {
    const others = this.otherAgents ? SCOPED_RULE_FOLDERS : [];
    return [...others, CLAWAI_RULE_FOLDER].flatMap((source) => this.readFolder(root, source, ''));
  }

  private nestedRules(root: string, folder: string): readonly ScopedRuleFile[] {
    const names = this.otherAgents ? FOLDER_RULE_FILES : [];
    return [
      ...names.flatMap((name) => this.readFile(root, `${folder}/${name}`, 'folder', folder)),
      ...this.readFolder(root, CLAWAI_RULE_FOLDER, folder),
    ];
  }

  private readFolder(
    root: string,
    source: ScopedRuleSourceFolder,
    base: string,
  ): readonly ScopedRuleFile[] {
    const top = base === '' ? source.folder : `${base}/${source.folder}`;
    const found = resolve(root, top);
    if (found.kind === 'missing') return [];
    if (found.kind === 'refused') return [failed(top, source.format, base, 'link')];
    // Older projects keep `.clinerules` as one file.
    if (found.stats.isFile() && source.format === 'cline') {
      return this.readFile(root, top, source.format, base);
    }
    return this.list(root, top, source).flatMap((entry) =>
      typeof entry === 'string'
        ? this.readFile(root, entry, source.format, base)
        : [failed(entry.path, source.format, base, entry.problem)],
    );
  }

  /** The rule files under a rule folder, in name order. */
  private list(
    root: string,
    top: string,
    source: ScopedRuleSourceFolder,
  ): readonly ScopedRuleListing[] {
    const found: ScopedRuleListing[] = [];
    const waiting = [{ folder: top, depth: 1 }];
    for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
      const { folder, depth } = next;
      const names = namesIn(root, folder);
      if (typeof names === 'string') {
        found.push({ path: folder, problem: names });
        continue;
      }
      this.entries += names.length;
      if (this.entries > SCOPED_RULES_MAX_ENTRIES) {
        return [...found, { path: folder, problem: 'too-many' }];
      }
      const deeper = source.recursive && depth < SCOPED_RULES_MAX_DEPTH;
      for (const name of names) {
        const child = `${folder}/${name}`;
        if (name.toLowerCase().endsWith(source.extension)) found.push(child);
        else if (deeper && isFolder(root, child)) waiting.push({ folder: child, depth: depth + 1 });
      }
    }
    return found;
  }

  /** One rule file, or nothing when it does not exist. */
  private readFile(
    root: string,
    relative: string,
    format: ScopedRuleFormat,
    base: string,
  ): readonly ScopedRuleFile[] {
    const found = resolve(root, relative);
    if (found.kind === 'missing') return [];
    this.files += 1;
    if (this.files > SCOPED_RULES_MAX_FILES) return [failed(relative, format, base, 'too-many')];
    if (found.kind === 'refused') return [failed(relative, format, base, 'link')];
    const content = textOf(found.target, found.stats);
    if (typeof content !== 'string') return [failed(relative, format, base, content.problem)];
    const { scope, body } = parseScopedRule(format, content);
    if (scope.kind === 'broken') return [failed(relative, format, base, 'broken-header')];
    if (body.trim() === '') return [failed(relative, format, base, 'empty')];
    return [{ path: relative, format, base, scope, body }];
  }
}
