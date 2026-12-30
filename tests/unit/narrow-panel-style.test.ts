import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'media/chat.css'), 'utf8').replaceAll('\r\n', '\n');
const narrow = /@container panel \(max-width: 340px\) \{([\s\S]*?)\n\}/u.exec(css)?.[1] ?? '';

describe('a narrow chat panel', () => {
  it('gives the model picker and the Bypass warning their own lines', () => {
    expect(narrow).toMatch(/\.model-control \{\s+order: -1;\s+flex-basis: 100%;/u);
    expect(narrow).toMatch(/\.bypass-badge \{\s+order: 1;\s+flex-basis: 100%;/u);
  });
});
