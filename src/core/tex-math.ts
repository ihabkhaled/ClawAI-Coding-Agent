import { isMathAlphabet, mathLetters } from './tex-math-letters';
import {
  TEX_ACCENTS,
  TEX_DELIMITERS,
  TEX_ENVIRONMENTS,
  TEX_FUNCTIONS,
  TEX_IDENTIFIERS,
  TEX_IGNORED_COMMANDS,
  TEX_INTEGRALS,
  TEX_LIMIT_FUNCTIONS,
  TEX_LIMIT_OPERATORS,
  TEX_MAX_DEPTH,
  TEX_MAX_SOURCE_LENGTH,
  TEX_MAX_TOKENS,
  TEX_OPERATORS,
  TEX_SIZED_DELIMITER_PATTERN,
  TEX_SPACES,
} from './tex-math.constants';

import type { MathNode, MathTag } from './tex-math.types';

const TOKEN_PATTERN = /\\(?:[a-zA-Z]+|[^a-zA-Z])|\d+(?:\.\d+)?|\s+|[^\s]/gu;
const ROW_BREAK = '\\\\';
const PLAIN_OPERATORS = '+=<>()[]|/,;:!.?*-';
const FENCES = '()[]|';
const TEXT_COMMANDS: ReadonlySet<string> = new Set(['text', 'textrm', 'textbf', 'textit', 'mbox']);
const NAME_COMMANDS: ReadonlySet<string> = new Set(['mathrm', 'operatorname']);
const FRACTIONS: ReadonlySet<string> = new Set(['frac', 'dfrac', 'tfrac', 'cfrac']);

/** Thrown inside the reader only: the formula uses something this subset does not draw. */
class TexUnsupportedError extends Error {}

/**
 * Turns a TeX formula into a MathML tree, or `null` when any part of it is outside the subset, so a
 * formula is shown whole and right or not at all. `display` puts limits above and below their sign.
 */
export function texToMath(source: string, display: boolean): readonly MathNode[] | null {
  if (source.length > TEX_MAX_SOURCE_LENGTH) return null;
  const tokens = source.trim().match(TOKEN_PATTERN) ?? [];
  if (tokens.length === 0 || tokens.length > TEX_MAX_TOKENS) return null;
  try {
    return new TexReader([...tokens], display).read();
  } catch (error: unknown) {
    if (error instanceof TexUnsupportedError) return null;
    throw error;
  }
}

function node(tag: MathTag, children: readonly MathNode[]): MathNode {
  return { children, tag };
}

function token(
  tag: MathTag,
  text: string,
  attributes?: Readonly<Record<string, string>>,
): MathNode {
  return attributes === undefined ? { tag, text } : { attributes, tag, text };
}

/** MathML drops the spaces at both ends of a text, which are the ones that part it from the signs. */
function spacedText(text: string): string {
  const inner = text.trim();
  const start = text.startsWith(' ') ? '\u00a0' : '';
  const end = text.endsWith(' ') ? '\u00a0' : '';
  return `${start}${inner}${end}`;
}

function fence(text: string): MathNode {
  return token('mo', text, { stretchy: 'true' });
}

class TexReader {
  private position = 0;
  private depth = 0;

  constructor(
    private readonly tokens: string[],
    private readonly display: boolean,
  ) {}

  read(): readonly MathNode[] {
    const nodes = this.row([]);
    if (this.peek() !== undefined) throw new TexUnsupportedError();
    return nodes;
  }

  /** The next token that is not a space. */
  private peek(): string | undefined {
    while (/^\s/u.test(this.tokens[this.position] ?? '')) this.position += 1;
    return this.tokens[this.position];
  }

  private next(): string {
    const value = this.peek();
    if (value === undefined) throw new TexUnsupportedError();
    this.position += 1;
    return value;
  }

  private expect(value: string): void {
    if (this.next() !== value) throw new TexUnsupportedError();
  }

  private row(stops: readonly string[]): MathNode[] {
    this.depth += 1;
    if (this.depth > TEX_MAX_DEPTH) throw new TexUnsupportedError();
    const nodes: MathNode[] = [];
    for (let value = this.peek(); value !== undefined; value = this.peek()) {
      if (stops.includes(value)) break;
      if (TEX_IGNORED_COMMANDS.has(value.slice(1)) && value.startsWith('\\')) this.position += 1;
      else nodes.push(this.scripted());
    }
    this.depth -= 1;
    return nodes;
  }

  /** One symbol or group with what hangs above and below it. */
  private scripted(): MathNode {
    const name = this.peek() ?? '';
    const base = this.atom(this.next());
    let below: MathNode | undefined;
    let above: MathNode | undefined;
    let primes = '';
    for (let mark = this.peek(); mark !== undefined; mark = this.peek()) {
      if (mark === "'") {
        if (above !== undefined) throw new TexUnsupportedError();
        this.position += 1;
        primes += '′';
      } else if (mark === '_' && below === undefined) {
        this.position += 1;
        below = this.argument();
      } else if (mark === '^' && above === undefined) {
        this.position += 1;
        above = this.argument();
      } else if (mark === '\\limits') {
        this.position += 1;
      } else break;
    }
    if (primes !== '') {
      const prime = token('mo', primes);
      above = above === undefined ? prime : node('mrow', [prime, above]);
    }
    return this.withScripts(base, name, below, above);
  }

  private withScripts(
    base: MathNode,
    name: string,
    below: MathNode | undefined,
    above: MathNode | undefined,
  ): MathNode {
    const command = name.slice(1);
    const stacked =
      this.display &&
      name.startsWith('\\') &&
      (TEX_LIMIT_OPERATORS.has(command) || TEX_LIMIT_FUNCTIONS.has(command));
    if (below !== undefined && above !== undefined) {
      return node(stacked ? 'munderover' : 'msubsup', [base, below, above]);
    }
    if (below !== undefined) return node(stacked ? 'munder' : 'msub', [base, below]);
    if (above !== undefined) return node(stacked ? 'mover' : 'msup', [base, above]);
    return base;
  }

  /** What a command or `^` applies to: a group, or a single symbol, so `\frac12` is one half. */
  private argument(): MathNode {
    this.depth += 1;
    if (this.depth > TEX_MAX_DEPTH) throw new TexUnsupportedError();
    const result = this.singleArgument();
    this.depth -= 1;
    return result;
  }

  private singleArgument(): MathNode {
    const value = this.next();
    if (/^\d.+/u.test(value)) {
      this.position -= 1;
      this.tokens[this.position] = value.slice(1);
      return token('mn', value.charAt(0));
    }
    return this.atom(value);
  }

  private group(closer: string): MathNode {
    const nodes = this.row([closer]);
    this.expect(closer);
    const [only] = nodes;
    return only !== undefined && nodes.length === 1 ? only : node('mrow', nodes);
  }

  /** The characters between braces, exactly as written. */
  private rawArgument(): string {
    this.expect('{');
    let text = '';
    for (;;) {
      const value = this.tokens[this.position];
      if (value === undefined || value === '{' || value === '$') throw new TexUnsupportedError();
      this.position += 1;
      if (value === '}') return text;
      if (!value.startsWith('\\')) text += value;
      else if (/^\\[%$#&_ ]$/u.test(value)) text += value.slice(1);
      else throw new TexUnsupportedError();
    }
  }

  private atom(value: string): MathNode {
    if (value === '{') return this.group('}');
    if (value.startsWith('\\')) return this.command(value);
    if (/^\d/u.test(value)) return token('mn', value);
    if (/^\p{L}$/u.test(value)) return token('mi', value);
    if (value === '-') return token('mo', '−');
    if (value === '*') return token('mo', '∗');
    if (value === '~') return this.space('0.333em');
    if (!PLAIN_OPERATORS.includes(value)) throw new TexUnsupportedError();
    return token('mo', value, FENCES.includes(value) ? { stretchy: 'false' } : undefined);
  }

  private space(width: string): MathNode {
    return { attributes: { width }, tag: 'mspace' };
  }

  private command(value: string): MathNode {
    const name = value.slice(1);
    return this.symbol(value, name) ?? this.layout(value, name);
  }

  /** Commands that stand for one sign or word. */
  private symbol(value: string, name: string): MathNode | null {
    const identifier = TEX_IDENTIFIERS.get(name);
    if (identifier !== undefined) return token('mi', identifier);
    const operator =
      TEX_OPERATORS.get(name) ?? TEX_LIMIT_OPERATORS.get(name) ?? TEX_INTEGRALS.get(name);
    if (operator !== undefined) return token('mo', operator);
    if (TEX_FUNCTIONS.has(name) || TEX_LIMIT_FUNCTIONS.has(name)) return token('mi', name);
    const width = TEX_SPACES.get(name);
    if (width !== undefined) return this.space(width);
    const delimiter = TEX_DELIMITERS.get(value);
    return delimiter === undefined ? null : token('mo', delimiter, { stretchy: 'false' });
  }

  /** Commands that arrange the parts that follow them. */
  private layout(value: string, name: string): MathNode {
    if (FRACTIONS.has(name)) return node('mfrac', [this.argument(), this.argument()]);
    if (name === 'sqrt') return this.root();
    if (name === 'left') return this.fenced();
    if (name === 'begin') return this.environment();
    if (name === 'binom') return this.binomial();
    if (TEXT_COMMANDS.has(name)) return token('mtext', spacedText(this.rawArgument()));
    if (NAME_COMMANDS.has(name)) return token('mi', this.rawArgument(), { mathvariant: 'normal' });
    if (isMathAlphabet(name)) return this.styledLetters(name);
    if (TEX_SIZED_DELIMITER_PATTERN.test(value)) {
      return token('mo', this.delimiter(), { stretchy: 'false' });
    }
    if (name === 'underline') {
      return node('munder', [this.argument(), fence('_')]);
    }
    return this.accented(name);
  }

  /** A mark over the argument; an unknown command is unsupported. */
  private accented(name: string): MathNode {
    const accent = TEX_ACCENTS.get(name);
    if (accent === undefined) throw new TexUnsupportedError();
    const stretchy = /^(?:over|wide)/u.test(name) ? 'true' : 'false';
    return {
      attributes: { accent: 'true' },
      children: [this.argument(), token('mo', accent, { stretchy })],
      tag: 'mover',
    };
  }

  private styledLetters(name: string): MathNode {
    const raw = this.peek() === '{' ? this.rawArgument() : this.next();
    const letters = mathLetters(name, raw);
    if (letters === null) throw new TexUnsupportedError();
    return token('mi', letters);
  }

  private root(): MathNode {
    if (this.peek() !== '[') return node('msqrt', [this.argument()]);
    this.position += 1;
    const index = this.group(']');
    return node('mroot', [this.argument(), index]);
  }

  private binomial(): MathNode {
    const pair: MathNode = {
      attributes: { linethickness: '0' },
      children: [this.argument(), this.argument()],
      tag: 'mfrac',
    };
    return node('mrow', [fence('('), pair, fence(')')]);
  }

  private delimiter(): string {
    const delimiter = TEX_DELIMITERS.get(this.next());
    if (delimiter === undefined) throw new TexUnsupportedError();
    return delimiter;
  }

  private fenced(): MathNode {
    const open = this.delimiter();
    const nodes = this.row(['\\right']);
    this.expect('\\right');
    return this.between(open, nodes, this.delimiter());
  }

  private between(open: string, nodes: readonly MathNode[], close: string): MathNode {
    return node('mrow', [
      ...(open === '' ? [] : [fence(open)]),
      ...nodes,
      ...(close === '' ? [] : [fence(close)]),
    ]);
  }

  /** The cells of an environment, up to its end marker. */
  private tableRows(): MathNode[][] {
    const rows: MathNode[][] = [[]];
    for (;;) {
      const cell = this.row(['&', ROW_BREAK, '\\end']);
      rows.at(-1)?.push(node('mtd', cell));
      const stop = this.next();
      if (stop === ROW_BREAK) rows.push([]);
      else if (stop === '\\end') break;
    }
    return rows;
  }

  private environment(): MathNode {
    const name = this.rawArgument();
    const fences = TEX_ENVIRONMENTS.get(name);
    if (fences === undefined) throw new TexUnsupportedError();
    const rows = this.tableRows();
    if (this.rawArgument() !== name) throw new TexUnsupportedError();
    dropTrailingBreak(rows);
    const table: MathNode = {
      attributes: { class: tableClass(name) },
      children: rows.map((cells) => node('mtr', cells)),
      tag: 'mtable',
    };
    return this.between(fences[0], [table], fences[1]);
  }
}

/** A row break after the last row adds nothing. */
function dropTrailingBreak(rows: MathNode[][]): void {
  const last = rows.at(-1);
  if (last?.length === 1 && last[0]?.children?.length === 0 && rows.length > 1) rows.pop();
}

function tableClass(name: string): string {
  if (name.startsWith('align')) return 'rich-math-align';
  return name === 'cases' ? 'rich-math-cases' : 'rich-math-matrix';
}
