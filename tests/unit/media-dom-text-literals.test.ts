import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const MEDIA_DIR = join(__dirname, '..', '..', 'media');

/**
 * Guard rail for the webview scripts under `media/*.js`: every user-facing string
 * must flow through the `labels` object (or a translation helper) injected by the
 * extension host (see CLAUDE.md: "User text outside `vscode.l10n.t` / `package.nls`").
 * `media/*.js` itself has no access to `vscode.l10n.t`, so its own convention is the
 * `labels` indirection. This test statically scans the files for a plain English
 * string literal landing directly in the DOM, bypassing that indirection.
 *
 * Deliberately simple and pattern-based, not a full parser: false negatives (a
 * violation this cannot see) are acceptable, false positives on legitimate code are
 * not. It only flags literals that look like real phrases (two or more alphabetic
 * words), so short tokens such as tag names, icon glyphs, or CSS class names used as
 * arguments never trip it.
 */

const DOM_TEXT_SINKS = [
  // `el.textContent = '...'` / `el.innerText = '...'` / `el.innerHTML = '...'`
  /\.(?:textContent|innerText|innerHTML)\s*=\s*(['"`])((?:\\.|(?!\1).)*)\1/g,
  // `document.createTextNode('...')`, `el.insertAdjacentText(pos, '...')`,
  // `el.insertAdjacentHTML(pos, '...')`
  /\b(?:createTextNode|insertAdjacentText|insertAdjacentHTML)\s*\(\s*(?:[^(),]+,\s*)?(['"`])((?:\\.|(?!\1).)*)\1\s*\)/g,
];

// A literal only reads as a smuggled English phrase once it has at least two
// alphabetic words in it; a single identifier, glyph or CSS token is not one.
const LOOKS_LIKE_ENGLISH_PHRASE = /^[A-Za-z][A-Za-z'.,!?:;-]*(?:\s+[A-Za-z][A-Za-z'.,!?:;-]*)+$/;

interface Violation {
  file: string;
  literal: string;
}

function findDirectEnglishLiteralSinks(source: string): string[] {
  const literals: string[] = [];
  for (const pattern of DOM_TEXT_SINKS) {
    for (const match of source.matchAll(pattern)) {
      const literal = match[2]?.trim() ?? '';
      if (literal.length > 0 && LOOKS_LIKE_ENGLISH_PHRASE.test(literal)) {
        literals.push(literal);
      }
    }
  }
  return literals;
}

function scanMediaDirectory(): Violation[] {
  const violations: Violation[] = [];
  for (const file of readdirSync(MEDIA_DIR)) {
    if (!file.endsWith('.js')) {
      continue;
    }
    const source = readFileSync(join(MEDIA_DIR, file), 'utf8');
    for (const literal of findDirectEnglishLiteralSinks(source)) {
      violations.push({ file, literal });
    }
  }
  return violations;
}

describe('media/*.js keeps DOM text out of hardcoded English literals', () => {
  it('finds no direct English literal assigned to textContent/innerText/innerHTML or a DOM text-insertion call', () => {
    expect(scanMediaDirectory()).toEqual([]);
  });

  it('catches a literal English phrase assigned straight to textContent (proof the guard fires)', () => {
    const violation = `element.textContent = 'Loading your workspace';`;

    expect(findDirectEnglishLiteralSinks(violation)).toEqual(['Loading your workspace']);
  });

  it('catches a literal English phrase passed to insertAdjacentHTML (proof the guard fires)', () => {
    const violation = `banner.insertAdjacentHTML('beforeend', 'Connection lost, retrying');`;

    expect(findDirectEnglishLiteralSinks(violation)).toEqual(['Connection lost, retrying']);
  });

  it('does not flag the established labels/translation-helper indirection', () => {
    const clean = `
      elements.contextWarning.textContent = labels.contextOverflow;
      textElement('span', 'warning-shape', 'i');
      const text = document.createTextNode('');
      element.textContent = text;
    `;

    expect(findDirectEnglishLiteralSinks(clean)).toEqual([]);
  });
});
