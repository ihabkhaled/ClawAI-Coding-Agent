/** One piece of a wildcard pattern, named after what it matches. */
export type WildcardAtom =
  /** One given character. */
  | { readonly kind: 'literal'; readonly text: string }
  /** `[^/]` */
  | { readonly kind: 'one' }
  /** `[a-z]` or `[^a-z]`, as inclusive ranges; never a `/`. */
  | {
      readonly kind: 'class';
      readonly negated: boolean;
      readonly ranges: readonly (readonly [string, string])[];
    }
  /** `[^/]*` */
  | { readonly kind: 'segment' }
  /** `.*`, or `[\s\S]*` when `acrossLines` is set. */
  | { readonly kind: 'any'; readonly acrossLines: boolean }
  /** `(?:[^/]+/)*` */
  | { readonly kind: 'directories' }
  /** `(?:.*\/)?` */
  | { readonly kind: 'optional-prefix' }
  /** `(?:a|b)` */
  | { readonly kind: 'either'; readonly branches: readonly (readonly WildcardAtom[])[] };

export interface WildcardMatcher {
  /** Whether the whole value matches. */
  readonly test: (value: string) => boolean;
}

export interface WildcardEdge {
  /** Absent on a step that reads no character. */
  readonly accepts?: (character: string) => boolean;
  readonly to: number;
}
