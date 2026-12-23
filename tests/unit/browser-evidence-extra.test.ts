import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { browserEvidenceExtra } from '../../src/webview/extras/browser-evidence-extra';

const script = readFileSync(
  join(__dirname, '..', '..', 'media', 'extras', 'browser-evidence.js'),
  'utf8',
);
const markup = browserEvidenceExtra.markup?.((message) => `[${message}]`) ?? '';

describe('browserEvidenceExtra', () => {
  it('is hidden until a report arrives and announces its status', () => {
    expect(markup).toMatch(/<details id="browserEvidence"[^>]*\shidden/u);
    expect(markup).toContain('role="status"');
  });

  it('draws every element its script looks up', () => {
    const wanted = [...script.matchAll(/byId\('(\w+)'\)/gu)].map((match) => match[1] ?? '');
    expect(wanted.length).toBeGreaterThan(0);
    for (const id of wanted) expect(markup).toContain(`id="${id}"`);
  });

  it('carries every label its script reads, translated', () => {
    const wanted = new Set([...script.matchAll(/labels\.(\w+)/gu)].map((match) => match[1] ?? ''));
    for (const name of wanted) {
      const attribute = name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
      expect(markup).toContain(`data-${attribute}="[`);
    }
  });

  it('never turns page text into markup', () => {
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/u);
  });
});
