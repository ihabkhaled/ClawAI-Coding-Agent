import { describe, expect, it } from 'vitest';

import { texToMath } from '../../src/core/tex-math';

import type { MathNode } from '../../src/core/tex-math.types';

/** A short written form of the tree, so a test reads like the formula. */
function outline(nodes: readonly MathNode[] | null): string | null {
  return nodes === null
    ? null
    : nodes
        .map(({ children, tag, text }) =>
          children === undefined ? (text ?? tag) : `${tag}(${outline(children) ?? ''})`,
        )
        .join(' ');
}

describe('texToMath', () => {
  it.each([
    ['\\frac{a}{2}', 'mfrac(a 2)'],
    ['\\frac12', 'mfrac(1 2)'],
    ['x_i^2', 'msubsup(x i 2)'],
    ['x^{n+1}', 'msup(x mrow(n + 1))'],
    ['x^10', 'msup(x 1) 0'],
    ["f''(x)", 'msup(f ′′) ( x )'],
    ['\\sqrt{x}', 'msqrt(x)'],
    ['\\sqrt[3]{x}', 'mroot(x 3)'],
    ['\\alpha \\leq \\Omega', 'α ≤ Ω'],
    ['a - b * c', 'a − b ∗ c'],
    ['\\sum_{i=1}^{n} i', 'munderover(∑ mrow(i = 1) n) i'],
    ['\\sum\\limits_{k} k', 'munder(∑ k) k'],
    ['\\int_0^1 x', 'msubsup(∫ 0 1) x'],
    ['\\lim_{x \\to 0} x', 'munder(lim mrow(x → 0)) x'],
    ['\\left( x \\right]^2', 'msup(mrow(( x ]) 2)'],
    ['\\left. x \\right|', 'mrow(x |)'],
    ['\\mathbb{R} \\mathbf{v1} \\mathcal{L}', 'ℝ 𝐯𝟏 ℒ'],
    ['\\vec{v}', 'mover(v →)'],
    ['\\binom{n}{k}', 'mrow(( mfrac(n k) ))'],
    ['100\\%', '100 %'],
    [
      '\\begin{pmatrix} a & b \\\\ c & d \\\\ \\end{pmatrix}',
      'mrow(( mtable(mtr(mtd(a) mtd(b)) mtr(mtd(c) mtd(d))) ))',
    ],
    [
      '\\begin{cases} 1 & x > 0 \\\\ 0 & y \\end{cases}',
      'mrow({ mtable(mtr(mtd(1) mtd(x > 0)) mtr(mtd(0) mtd(y))))',
    ],
  ])('reads %s', (source, expected) => {
    expect(outline(texToMath(source, true))).toBe(expected);
  });

  it('puts limits beside the sign inside a sentence', () => {
    expect(outline(texToMath('\\sum_i^n i', false))).toBe('msubsup(∑ i n) i');
  });

  it('keeps the spaces around words', () => {
    expect(texToMath('x \\text{ if } y', true)?.[1]).toEqual({
      tag: 'mtext',
      text: '\u00a0if\u00a0',
    });
  });

  it.each([
    '',
    '\\unknown{x}',
    '\\href{https://evil.example}{x}',
    '\\includegraphics{x}',
    '{x',
    'x}',
    '\\frac{a}',
    'x^',
    '^2',
    'x^2^3',
    '\\left( x',
    '\\begin{matrix} a',
    '\\begin{matrix} a \\end{pmatrix}',
    '\\begin{tikzpicture} \\end{tikzpicture}',
    'a & b',
    '\\text{a {b} c}',
    '\\mathbb{\\alpha}',
    '{'.repeat(200) + 'x' + '}'.repeat(200),
    '\\sqrt'.repeat(500) + 'x',
    'x+'.repeat(1_500) + 'x',
  ])('refuses what it cannot draw whole: %#', (source) => {
    expect(texToMath(source, true)).toBeNull();
  });
});
