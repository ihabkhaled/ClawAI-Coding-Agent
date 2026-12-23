import { describe, expect, it } from 'vitest';

import {
  codeMapGraph,
  codeMapMarkdown,
  codeMapPicture,
  nextSteps,
  placeLabel,
} from '../../src/core/code-map-view';
import { codePageHtml } from '../../src/core/code-page-html';
import { CODE_PAGE_SCRIPT } from '../../src/core/code-page-script.constants';

import type { CodeMap } from '../../src/core/code-map.types';

const map: CodeMap = {
  title: 'Sign in',
  dropped: 0,
  steps: [
    { title: 'Form', detail: 'The user submits.', path: 'src/ui/login.ts', line: 12 },
    { title: 'Check', detail: '', path: 'src/auth/check (v2).ts', line: 40 },
    { title: 'Token', detail: 'Issued.', path: 'src/auth/token.ts', line: 7 },
  ],
  arrows: [
    { from: 0, to: 1, label: 'posts' },
    { from: 0, to: 2, label: '' },
  ],
};

describe('code map view', () => {
  it('labels a place as path and line', () => {
    expect(placeLabel({ path: 'a/b.ts', line: 3 })).toBe('a/b.ts:3');
  });

  it('lists what follows a step, with the labels', () => {
    expect(nextSteps(map, 0)).toBe('2 (posts), 3');
    expect(nextSteps(map, 2)).toBe('');
  });

  it('makes one node per step and one edge per arrow', () => {
    const graph = codeMapGraph(map);
    expect(graph.nodes).toHaveLength(3);
    expect(graph.edges).toHaveLength(2);
    expect(graph.nodes[0]?.label).toContain('1. Form');
    expect(graph.nodes[0]?.label).toContain('login.ts:12');
  });

  it('draws one clickable box per step, numbered as the steps are', () => {
    const picture = codeMapPicture(map);
    expect(picture.boxes.map(({ index }) => index)).toEqual([0, 1, 2]);
    expect(picture.boxes[1]?.name).toBe('2. Check, src/auth/check (v2).ts:40');
    expect(picture.width).toBeGreaterThan(0);
    expect(picture.height).toBeGreaterThan(0);
    expect(picture.shapes.length).toBeGreaterThan(0);
  });

  it('writes the markdown with encoded relative links and a Mermaid block', () => {
    const text = codeMapMarkdown(map, ['A model wrote this.']);
    expect(text).toContain('1. **Form**');
    expect(text).toContain('(src/auth/check%20%28v2%29.ts#L40)');
    expect(text).toContain('```mermaid');
    expect(text).toContain('→ 2 \\(posts\\)\\, 3');
  });

  it('cannot be turned into a link, an image or a heading by model text', () => {
    const hostile: CodeMap = {
      ...map,
      title: '[x](javascript:alert(1))',
      steps: [{ title: '![i](http://evil.test/a.png)', detail: '# H', path: 'a.ts', line: 1 }],
      arrows: [],
    };
    const text = codeMapMarkdown(hostile, ['<img src=x>']);
    expect(text).not.toContain('](javascript');
    expect(text).not.toContain('![i](');
    expect(text.split('\n').find((line) => line.startsWith('# '))).toBe(
      '# \\[x\\]\\(javascript\\:alert\\(1\\)\\)',
    );
  });

  it('handles a single step with no arrows', () => {
    const one: CodeMap = { ...map, steps: map.steps.slice(0, 1), arrows: [] };
    expect(codeMapPicture(one).boxes).toHaveLength(1);
  });
});

describe('code page markup', () => {
  const html = codePageHtml({
    nonce: 'abc"def',
    title: '<b>Title</b>',
    language: 'ar',
    rightsReserved: 'All rights reserved.',
  });

  it('loads nothing and runs only the nonce script', () => {
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("script-src 'nonce-abc&quot;def'");
    expect(html).not.toMatch(/(?:src|href)="https?:\/\/(?!claw-ai\.co)/u);
    expect(html).not.toContain('unsafe-inline');
    expect(html).not.toContain('unsafe-eval');
  });

  it('escapes the title and the nonce, and flips direction for Arabic and Persian', () => {
    expect(html).toContain('&lt;b&gt;Title&lt;/b&gt;');
    expect(html).toContain('dir="rtl"');
    expect(
      codePageHtml({ nonce: 'n', title: 't', language: 'fa-IR', rightsReserved: 'r' }),
    ).toContain('dir="rtl"');
    expect(codePageHtml({ nonce: 'n', title: 't', language: 'en', rightsReserved: 'r' })).toContain(
      'dir="ltr"',
    );
  });

  it('shows the copyright notice and an empty page for the script to fill', () => {
    expect(html).toContain('claw-ai.co');
    expect(html).toContain('<main id="page"></main>');
  });
});

describe('code page script', () => {
  it('puts every piece of text in with textContent, never as markup', () => {
    expect(CODE_PAGE_SCRIPT).not.toMatch(
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/u,
    );
    expect(CODE_PAGE_SCRIPT).toContain('textContent');
    expect(CODE_PAGE_SCRIPT).toContain('createElementNS');
  });

  it('loads nothing remote and sends only a number back', () => {
    expect(CODE_PAGE_SCRIPT).not.toMatch(
      /fetch\(|XMLHttpRequest|import\(|WebSocket|http:\/\/(?!www\.w3\.org)|https:\/\//u,
    );
    expect(CODE_PAGE_SCRIPT).toContain("type: 'open', index");
    expect(CODE_PAGE_SCRIPT).toContain("type: 'action', index");
  });

  it('draws only the shape kinds it lists', () => {
    expect(CODE_PAGE_SCRIPT).toContain('Object.hasOwn(ATTRIBUTES, shape.kind)');
  });
});
