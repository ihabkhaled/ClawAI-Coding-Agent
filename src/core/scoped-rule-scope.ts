import { parseRuleHeader } from './scoped-rule-header';
import {
  SCOPED_RULE_MAX_EXPANDED,
  SCOPED_RULE_MAX_PATTERNS,
  SCOPED_RULE_PATTERN_CHARS,
} from './scoped-rule.constants';

import type {
  ParsedScopedRule,
  RuleHeader,
  ScopedRuleFormat,
  ScopedRuleScope,
} from './scoped-rule.types';

type Fields = Extract<RuleHeader, { kind: 'fields' }>['fields'];

const ALWAYS: ScopedRuleScope = { kind: 'always' };
const MANUAL: ScopedRuleScope = { kind: 'manual' };
const BROKEN: ScopedRuleScope = { kind: 'broken' };

/** A `{a,b}` group that holds no other group. */
const BRACE_GROUP = /\{([^{}]{0,200})\}/u;

/** A pattern with its `{a,b}` groups written out, or nothing when that makes too many. */
export function expandBraces(pattern: string): readonly string[] | undefined {
  const waiting = [pattern];
  const done = new Set<string>();
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    const group = BRACE_GROUP.exec(next);
    if (group === null) {
      done.add(next);
    } else {
      const before = next.slice(0, group.index);
      const after = next.slice(group.index + group[0].length);
      waiting.push(...(group[1] ?? '').split(',').map((part) => `${before}${part}${after}`));
    }
    if (waiting.length + done.size > SCOPED_RULE_MAX_EXPANDED) return undefined;
  }
  return [...done];
}

/** A pattern relative to its folder; `src/` means everything in it. Nothing when it is not allowed. */
function cleanPattern(raw: string): string | undefined {
  const pattern = raw.replace(/^(?:\.?\/)+/u, '');
  if (pattern === '' || pattern.length > SCOPED_RULE_PATTERN_CHARS) return undefined;
  if (pattern.startsWith('!') || pattern.split('/').includes('..')) return undefined;
  return pattern.endsWith('/') ? `${pattern}**` : pattern;
}

function pathScope(values: readonly string[]): ScopedRuleScope {
  if (values.length > SCOPED_RULE_MAX_PATTERNS) return BROKEN;
  const patterns: string[] = [];
  let expanded = 0;
  for (const value of values) {
    const pattern = cleanPattern(value);
    const written = pattern === undefined ? undefined : expandBraces(pattern);
    if (pattern === undefined || written === undefined) return BROKEN;
    expanded += written.length;
    patterns.push(pattern);
  }
  return expanded > SCOPED_RULE_MAX_EXPANDED ? BROKEN : { kind: 'paths', patterns };
}

/** `.clawai/rules` and `.clinerules`: `paths`; none means always, an empty list means never. */
function pathsScope(fields: Fields): ScopedRuleScope {
  const paths = fields.get('paths');
  if (paths === undefined) return ALWAYS;
  return paths.length === 0 ? { kind: 'off' } : pathScope(paths);
}

/** Cursor: `alwaysApply: true` wins, then `globs`; otherwise its model or its user picks the rule. */
function cursorScope(fields: Fields): ScopedRuleScope {
  const always = fields.get('alwaysapply') ?? [];
  const value = always[0]?.toLowerCase() ?? 'false';
  if (always.length > 1 || (value !== 'true' && value !== 'false')) return BROKEN;
  if (value === 'true') return ALWAYS;
  const globs = fields.get('globs') ?? [];
  return globs.length === 0 ? MANUAL : pathScope(globs);
}

/** GitHub Copilot: `applyTo`; without it the file is not applied on its own. */
function copilotScope(fields: Fields): ScopedRuleScope {
  const patterns = fields.get('applyto') ?? [];
  return patterns.length === 0 ? MANUAL : pathScope(patterns);
}

/** Windsurf: `trigger` names one of four ways; `glob` goes with `globs`. */
function windsurfScope(fields: Fields): ScopedRuleScope {
  const globs = fields.get('globs') ?? [];
  const trigger = fields.get('trigger');
  if (trigger === undefined) return globs.length === 0 ? ALWAYS : pathScope(globs);
  switch (trigger.length === 1 ? trigger[0] : undefined) {
    case 'always_on':
      return ALWAYS;
    case 'glob':
      return globs.length === 0 ? BROKEN : pathScope(globs);
    case 'model_decision':
    case 'manual':
      return MANUAL;
    default:
      return BROKEN;
  }
}

function headerScope(format: ScopedRuleFormat, fields: Fields): ScopedRuleScope {
  switch (format) {
    case 'cursor':
      return cursorScope(fields);
    case 'copilot':
      return copilotScope(fields);
    case 'windsurf':
      return windsurfScope(fields);
    case 'clawai':
    case 'cline':
      return pathsScope(fields);
    case 'folder':
      return ALWAYS;
  }
}

/** When a rule file applies and what it says, by the rules of the agent it was written for. */
export function parseScopedRule(format: ScopedRuleFormat, content: string): ParsedScopedRule {
  // `AGENTS.md` and `CLAUDE.md` are plain Markdown: a line of dashes on top is not a header.
  if (format === 'folder') return { scope: ALWAYS, body: content };
  const header = parseRuleHeader(content);
  if (header.kind === 'broken') return { scope: BROKEN, body: '' };
  if (header.kind === 'none') {
    const chosen = format === 'cursor' || format === 'copilot';
    return { scope: chosen ? MANUAL : ALWAYS, body: header.body };
  }
  return { scope: headerScope(format, header.fields), body: header.body };
}
