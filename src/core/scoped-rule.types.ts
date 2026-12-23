/** Whose convention a rule file follows. `folder` is a nested `AGENTS.md` or `CLAUDE.md`. */
export type ScopedRuleFormat = 'clawai' | 'cursor' | 'cline' | 'copilot' | 'windsurf' | 'folder';

/** When a rule file is used, as its header says. */
export type ScopedRuleScope =
  | { readonly kind: 'always' }
  | { readonly kind: 'paths'; readonly patterns: readonly string[] }
  /** The other agent waits for its model or its user to choose this rule. It is never loaded here. */
  | { readonly kind: 'manual' }
  /** `paths: []`, the documented way to switch a rule off. */
  | { readonly kind: 'off' }
  | { readonly kind: 'broken' };

/** The header fields that say when a rule applies. Every other field is ignored. */
export type RuleHeader =
  | { readonly kind: 'none'; readonly body: string }
  | { readonly kind: 'broken' }
  | {
      readonly kind: 'fields';
      readonly fields: ReadonlyMap<string, readonly string[]>;
      readonly body: string;
    };

export interface ParsedScopedRule {
  readonly scope: ScopedRuleScope;
  readonly body: string;
}
