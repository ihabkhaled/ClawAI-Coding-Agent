import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..', '..');
const ROUTERS: readonly string[] = [
  'CLAUDE.md',
  'AGENTS.md',
  'CODEX.md',
  'GEMINI.md',
  '.github/copilot-instructions.md',
];
const LINE =
  '**Every new chat or window opens with the progress board, bars and percentages, unasked ([rule 31](';

describe('every new chat opens with the progress board (rule 31)', () => {
  it.each(ROUTERS)('%s says so', (file) => {
    expect(readFileSync(path.join(ROOT, file), 'utf8')).toContain(LINE);
  });
});
