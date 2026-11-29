import type { WildcardAtom } from '../core/wildcard-matcher.types';

/** The branches of one open `{`, and the branch being filled. */
interface Group {
  readonly branches: WildcardAtom[][];
}

function plainAtom(text: string): WildcardAtom {
  if (text === '*') return { kind: 'segment' };
  return text === '?' ? { kind: 'one' } : { kind: 'literal', text };
}

/** The atom a `**` stands for: with a following `/`, any directories or none. */
function doubleStar(slashFollows: boolean): WildcardAtom {
  return slashFollows ? { kind: 'optional-prefix' } : { kind: 'any', acrossLines: false };
}

class FileGlob {
  private readonly open: Group[] = [{ branches: [[]] }];

  private add(atom: WildcardAtom): void {
    this.open.at(-1)?.branches.at(-1)?.push(atom);
  }

  private closeGroup(): void {
    const group = this.open.pop();
    if (group !== undefined) this.add({ kind: 'either', branches: group.branches });
  }

  /** Reads the character at `index` and returns the index after what it used. */
  private read(pattern: string, index: number): number {
    const text = String.fromCodePoint(pattern.codePointAt(index) ?? 0);
    if (text === '*' && pattern.charAt(index + 1) === '*') {
      const slash = pattern.charAt(index + 2) === '/';
      this.add(doubleStar(slash));
      return index + (slash ? 3 : 2);
    }
    const inside = this.open.length > 1;
    if (text === '{') this.open.push({ branches: [[]] });
    else if (inside && text === '}') this.closeGroup();
    else if (inside && text === ',') this.open.at(-1)?.branches.push([]);
    else this.add(plainAtom(text));
    return index + text.length;
  }

  public atoms(pattern: string): WildcardAtom[] {
    for (let index = 0; index < pattern.length;) index = this.read(pattern, index);
    while (this.open.length > 1) this.closeGroup();
    return this.open[0]?.branches[0] ?? [];
  }
}

/** A file pattern as atoms. One with no `/` matches the file name at any depth. */
export function fileGlobAtoms(pattern: string): readonly WildcardAtom[] {
  const atoms = new FileGlob().atoms(pattern);
  return pattern.includes('/') ? atoms : [{ kind: 'optional-prefix' }, ...atoms];
}
