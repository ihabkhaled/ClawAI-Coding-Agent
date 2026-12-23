import type { SYMBOL_TOPICS } from './symbol-explanation.constants';

/** `here` is the place the user asked from, used when the language service names no definition. */
export type SymbolPlaceKind = 'caller' | 'definition' | 'here' | 'use';

/** A line that was opened and read. `id` is ours (`P1`, ...), the only thing the model may cite. */
export interface SymbolPlace {
  readonly id: string;
  readonly kind: SymbolPlaceKind;
  readonly path: string;
  readonly line: number;
  readonly excerpt: string;
}

export interface SymbolEvidence {
  readonly name: string;
  readonly places: readonly SymbolPlace[];
  /** What the language service reported, before any limit. */
  readonly callersFound: number;
  readonly usesFound: number;
  /** Places tried and not read: outside the folder, excluded, ignored, secret-looking or too large. */
  readonly withheld: number;
  /** False when no language service answered and only the text around the cursor was used. */
  readonly languageService: boolean;
}

export type SymbolTopic = (typeof SYMBOL_TOPICS)[number];

export interface SymbolClaim {
  readonly topic: SymbolTopic;
  readonly text: string;
  /** Ids of places that exist. Empty means the claim has no checked place. */
  readonly places: readonly string[];
}
