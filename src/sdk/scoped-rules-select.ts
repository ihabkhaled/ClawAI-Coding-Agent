import { createHash } from 'node:crypto';

import { redactText } from '../core/redaction';
import { expandBraces } from '../core/scoped-rule-scope';

import { compileGlobMatcher } from './knowledge-glob-match';
import { withoutHidden } from './knowledge-sanitize';
import {
  SCOPED_RULES_CLOSE,
  SCOPED_RULES_LABEL,
  SCOPED_RULES_MATCH_WORK,
  SCOPED_RULES_OPEN,
} from './scoped-rules.constants';

import type {
  ScopedRuleEntry,
  ScopedRuleFile,
  ScopedRuleMatch,
  ScopedRuleSelection,
  ScopedRuleSelectionInput,
  ScopedRuleStatus,
} from './scoped-rules.types';

/** Anything that could open or close the block from inside a rule. */
const BLOCK_TAG = /<(?=\s{0,9}\/?\s{0,9}workspace-rules)/giu;
const WILDCARD = /[*?[{]/u;

interface Candidate {
  readonly rule: ScopedRuleFile;
  readonly match: ScopedRuleMatch;
  /** How many named folders lead to the rule's files; more is more specific. */
  readonly depth: number;
  /** How many fixed characters the pattern has, for rules of the same depth. */
  readonly fixed: number;
}

/** The path of `file` inside `base`, or nothing when it is elsewhere. */
function inside(base: string, file: string): string | undefined {
  if (base === '') return file;
  return file.startsWith(`${base}/`) ? file.slice(base.length + 1) : undefined;
}

/** Tests patterns until the step's share of matching work is used up. */
class PatternTester {
  private left = SCOPED_RULES_MATCH_WORK;

  /** Whether the pattern matches, or nothing when there is no work left. */
  test(pattern: string, file: string): boolean | undefined {
    for (const written of expandBraces(pattern) ?? []) {
      this.left -= written.length * file.length;
      if (this.left < 0) return undefined;
      if (compileGlobMatcher(written).test(file, false)) return true;
    }
    return false;
  }
}

/** Why the rule applies to one of the files, `undefined` when it does not, or `over-limit`. */
function matchRule(
  rule: ScopedRuleFile,
  files: readonly string[],
  tester: PatternTester,
): ScopedRuleMatch | 'over-limit' | undefined {
  const { base, scope } = rule;
  if (scope.kind === 'always' && base === '') return {};
  for (const file of files) {
    const relative = inside(base, file);
    if (relative === undefined) continue;
    if (scope.kind !== 'paths') return { file };
    for (const pattern of scope.patterns) {
      const matched = tester.test(pattern, relative);
      if (matched === undefined) return 'over-limit';
      if (matched) return { file, pattern };
    }
  }
  return undefined;
}

function candidate(rule: ScopedRuleFile, match: ScopedRuleMatch): Candidate {
  const base = rule.base === '' ? [] : rule.base.split('/');
  const pattern = match.pattern ?? '';
  const steps = pattern.split('/');
  const firstWild = steps.findIndex((step) => WILDCARD.test(step));
  const named = firstWild < 0 ? steps.length - 1 : firstWild;
  const fixed = pattern.replace(/[*?[\]{}]/gu, '').length;
  return { rule, match, depth: base.length + named, fixed: rule.base.length + fixed };
}

function byName(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** ClawAI's own rule comes after another agent's of the same reach. */
function ownRank({ rule }: Candidate): number {
  return rule.format === 'clawai' ? 1 : 0;
}

/** Least specific first. */
function bySpecificity(left: Candidate, right: Candidate): number {
  return (
    left.depth - right.depth ||
    left.fixed - right.fixed ||
    ownRank(left) - ownRank(right) ||
    byName(left.rule.path, right.rule.path)
  );
}

/** One line of repository text: a path or a pattern. */
function oneLine(text: string): string {
  return withoutHidden(text).replace(/\s+/gu, ' ').replace(BLOCK_TAG, '(');
}

function reason({ file, pattern }: ScopedRuleMatch): string {
  if (file === undefined) return 'always';
  const suffix = pattern === undefined ? '' : `, ${oneLine(pattern)}`;
  return `for ${oneLine(file)}${suffix}`;
}

/** The rule text as it is sent: no secrets, no hidden characters, no way out of the block. */
function ruleText(rule: ScopedRuleFile): string {
  return redactText(withoutHidden(rule.body)).replace(BLOCK_TAG, '(').trim();
}

/** Why a rule is not even matched against the files. */
function restingStatus(
  rule: ScopedRuleFile,
  disabled: ReadonlySet<string>,
): ScopedRuleStatus | undefined {
  if (rule.problem !== undefined || rule.scope.kind === 'broken') return 'problem';
  if (disabled.has(rule.path)) return 'disabled';
  return rule.scope.kind === 'manual' || rule.scope.kind === 'off' ? rule.scope.kind : undefined;
}

function restingEntry(rule: ScopedRuleFile, status: ScopedRuleStatus): ScopedRuleEntry {
  return {
    path: rule.path,
    status,
    ...(rule.problem === undefined ? {} : { problem: rule.problem }),
  };
}

/** Fills the room from the most specific rule down, and returns what was kept in reading order. */
function keepWithinRoom(ordered: readonly Candidate[], input: ScopedRuleSelectionInput) {
  const used: ScopedRuleEntry[] = [];
  const dropped: ScopedRuleEntry[] = [];
  const sections: string[] = [];
  const fingerprints: string[] = [];
  // The two line breaks are the ones around the label.
  let room =
    input.maxChars -
    [SCOPED_RULES_OPEN, SCOPED_RULES_LABEL, SCOPED_RULES_CLOSE].join('').length -
    2;
  for (const { rule, match } of [...ordered].reverse()) {
    const text = ruleText(rule);
    const fingerprint = createHash('sha256').update(text).digest('hex');
    if (fingerprints.includes(fingerprint) || input.isKnown?.(fingerprint, text) === true) {
      dropped.unshift({ path: rule.path, status: 'duplicate', match });
      continue;
    }
    const section = `## ${oneLine(rule.path)} (${reason(match)})\n${text}`;
    if (section.length + 1 > room) {
      dropped.unshift({ path: rule.path, status: 'over-limit', match });
      continue;
    }
    room -= section.length + 1;
    fingerprints.push(fingerprint);
    used.unshift({ path: rule.path, status: 'used', match });
    sections.unshift(section);
  }
  return { used, dropped, sections, fingerprints };
}

/**
 * Picks the rules for the files in play.
 *
 * The most specific rule is written last and is the last to be dropped: when
 * the room is short, a rule for one folder is worth more than a general one.
 * The same text found twice is kept once, at its most specific place.
 */
export function selectScopedRules(input: ScopedRuleSelectionInput): ScopedRuleSelection {
  const tester = new PatternTester();
  const resting: ScopedRuleEntry[] = [];
  const candidates: Candidate[] = [];
  for (const rule of input.rules) {
    const status = restingStatus(rule, input.disabled);
    if (status !== undefined) {
      resting.push(restingEntry(rule, status));
      continue;
    }
    const match = matchRule(rule, input.files, tester);
    if (match === undefined) resting.push(restingEntry(rule, 'no-match'));
    else if (match === 'over-limit') resting.push(restingEntry(rule, 'over-limit'));
    else candidates.push(candidate(rule, match));
  }
  const kept = keepWithinRoom(candidates.sort(bySpecificity), input);
  const block = [SCOPED_RULES_OPEN, SCOPED_RULES_LABEL, ...kept.sections, SCOPED_RULES_CLOSE];
  return {
    entries: [...kept.used, ...kept.dropped, ...resting],
    text: kept.sections.length === 0 ? '' : block.join('\n'),
    fingerprints: kept.fingerprints,
  };
}
