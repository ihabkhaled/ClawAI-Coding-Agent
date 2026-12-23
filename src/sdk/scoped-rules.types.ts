import type { ScopedRuleFormat, ScopedRuleScope } from '../core/scoped-rule.types';

export interface ScopedRuleSourceFolder {
  readonly format: ScopedRuleFormat;
  readonly folder: string;
  readonly extension: string;
  readonly recursive: boolean;
}

/** Which rule files are read: every supported agent's, or only ClawAI's own. */
export type ScopedRuleSources = 'all' | 'clawai';

/** Why a rule file, or a folder of them, could not be used. */
export type ScopedRuleProblem =
  | 'broken-header'
  | 'empty'
  | 'too-large'
  | 'unreadable'
  /** A link that leaves the workspace, is absolute, or reaches a secret-looking file. */
  | 'link'
  | 'too-many';

export interface ScopedRuleFile {
  /** Workspace-relative, forward slashes. */
  readonly path: string;
  readonly format: ScopedRuleFormat;
  /** The folder its patterns are relative to; empty for the top of the workspace. */
  readonly base: string;
  readonly scope: ScopedRuleScope;
  readonly body: string;
  readonly problem?: ScopedRuleProblem;
}

/** A rule file, or a rule folder that could not be listed. */
export type ScopedRuleListing =
  string | { readonly path: string; readonly problem: ScopedRuleProblem };

/** Why a rule applies: always, or because of this file (and pattern, or the folder it is in). */
export interface ScopedRuleMatch {
  readonly file?: string;
  readonly pattern?: string;
}

export type ScopedRuleStatus =
  'used' | 'duplicate' | 'over-limit' | 'no-match' | 'manual' | 'off' | 'disabled' | 'problem';

/** One rule file and what was decided about it. */
export interface ScopedRuleEntry {
  readonly path: string;
  readonly status: ScopedRuleStatus;
  readonly match?: ScopedRuleMatch;
  readonly problem?: ScopedRuleProblem;
}

export interface ScopedRuleSelectionInput {
  readonly rules: readonly ScopedRuleFile[];
  /** Workspace-relative files in play. */
  readonly files: readonly string[];
  readonly disabled: ReadonlySet<string>;
  readonly maxChars: number;
  /** Whether the model already has this rule text. */
  readonly isKnown?: (fingerprint: string, text: string) => boolean;
}

export interface ScopedRuleSelection {
  /** The rules in use, least specific first, then the ones that are not. */
  readonly entries: readonly ScopedRuleEntry[];
  /** The block for the model; empty when no rule is in use. */
  readonly text: string;
  /** Fingerprints of the rules in `text`. */
  readonly fingerprints: readonly string[];
}

export interface ScopedRuleOptions {
  readonly sources?: ScopedRuleSources;
  /** Rule files the user switched off, by path. */
  readonly disabled?: ReadonlySet<string>;
  /** Names the workspace goes by in a tool call's `rootKey`; a call that names another is skipped. */
  readonly rootKeys?: ReadonlySet<string>;
}
