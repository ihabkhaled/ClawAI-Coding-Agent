/**
 * Wildcard matching whose time grows with the length of the value, whatever the
 * pattern holds.
 *
 * Patterns come from project policy files, a model or the user. Turned into a
 * regular expression, a few stars were enough to run for hours on a value of a
 * few hundred characters. Here every position the pattern could be in is kept at
 * once (a non-deterministic automaton), so nothing is ever tried twice.
 */
import type { WildcardAtom, WildcardEdge, WildcardMatcher } from './wildcard-matcher.types';

type Accepts = (character: string) => boolean;

/** Line feed, carriage return and the two Unicode line separators. */
const LINE_BREAKS: ReadonlySet<number> = new Set([0x0a, 0x0d, 0x20_28, 0x20_29]);
const SPECIALS = /[.*+?^${}()|[\]\\]/gu;

const notSlash: Accepts = (character) => character !== '/';
const slash: Accepts = (character) => character === '/';
const anyCharacter: Accepts = () => true;
const sameLine: Accepts = (character) => !LINE_BREAKS.has(character.codePointAt(0) ?? 0);

function literal(text: string, ignoreCase: boolean): Accepts {
  if (!ignoreCase) return (character) => character === text;
  // The same case folding a case-insensitive regular expression uses.
  const folded = new RegExp(`^${text.replaceAll(SPECIALS, String.raw`\$&`)}$`, 'iu');
  return (character) => character === text || folded.test(character);
}

/** Bounds are compared by code point; a class ignores `ignoreCase`, so fold both sides first. */
function characterClass(atom: Extract<WildcardAtom, { kind: 'class' }>): Accepts {
  const bounds = atom.ranges.map(
    ([from, to]) => [from.codePointAt(0) ?? 0, to.codePointAt(0) ?? 0] as const,
  );
  return (character) => {
    if (character === '/') return false;
    const code = character.codePointAt(0) ?? 0;
    return bounds.some(([from, to]) => code >= from && code <= to) !== atom.negated;
  };
}

class Automaton {
  public readonly states: WildcardEdge[][] = [[]];

  public constructor(private readonly ignoreCase: boolean) {}

  public sequence(atoms: readonly WildcardAtom[], from: number): number {
    return atoms.reduce((state, atom) => this.atom(atom, state), from);
  }

  private state(): number {
    return this.states.push([]) - 1;
  }

  private edge(from: number, to: number, accepts?: Accepts): void {
    this.states[from]?.push(accepts === undefined ? { to } : { to, accepts });
  }

  /** A fresh state that `accepts` loops on, reached from `from` without reading. */
  private loop(from: number, accepts: Accepts): number {
    const hub = this.state();
    this.edge(from, hub);
    this.edge(hub, hub, accepts);
    return hub;
  }

  private then(from: number, accepts?: Accepts): number {
    const to = this.state();
    this.edge(from, to, accepts);
    return to;
  }

  private atom(atom: WildcardAtom, from: number): number {
    if (atom.kind === 'literal') return this.then(from, literal(atom.text, this.ignoreCase));
    if (atom.kind === 'one') return this.then(from, notSlash);
    if (atom.kind === 'class') return this.then(from, characterClass(atom));
    if (atom.kind === 'segment') return this.then(this.loop(from, notSlash));
    if (atom.kind === 'any') {
      return this.then(this.loop(from, atom.acrossLines ? anyCharacter : sameLine));
    }
    if (atom.kind === 'either') return this.either(atom.branches, from);
    return atom.kind === 'directories' ? this.directories(from) : this.optionalPrefix(from);
  }

  private directories(from: number): number {
    const hub = this.then(from);
    const name = this.then(hub, notSlash);
    this.edge(name, name, notSlash);
    this.edge(name, hub, slash);
    return this.then(hub);
  }

  private optionalPrefix(from: number): number {
    const end = this.then(from);
    this.edge(this.loop(from, sameLine), end, slash);
    return end;
  }

  private either(branches: readonly (readonly WildcardAtom[])[], from: number): number {
    const end = this.state();
    for (const branch of branches) {
      this.edge(this.sequence(branch, this.then(from)), end);
    }
    return end;
  }
}

/** The given states and every state reachable from them without reading a character. */
function closure(states: readonly WildcardEdge[][], from: Iterable<number>): Set<number> {
  const reached = new Set(from);
  // A set grows while it is walked, so states added here are visited too.
  for (const state of reached) {
    for (const edge of states[state] ?? []) {
      if (edge.accepts === undefined) reached.add(edge.to);
    }
  }
  return reached;
}

function step(
  states: readonly WildcardEdge[][],
  current: ReadonlySet<number>,
  character: string,
): number[] {
  const next: number[] = [];
  for (const state of current) {
    for (const edge of states[state] ?? []) {
      if (edge.accepts?.(character) === true) next.push(edge.to);
    }
  }
  return next;
}

export function wildcardMatcher(
  atoms: readonly WildcardAtom[],
  ignoreCase: boolean,
): WildcardMatcher {
  const automaton = new Automaton(ignoreCase);
  const end = automaton.sequence(atoms, 0);
  const { states } = automaton;
  return {
    test: (value) => {
      let current = closure(states, [0]);
      for (const character of value) {
        current = closure(states, step(states, current, character));
        if (current.size === 0) return false;
      }
      return current.has(end);
    },
  };
}
