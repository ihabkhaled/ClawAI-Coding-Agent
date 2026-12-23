import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const FEATURES_DIRECTORY = join(__dirname, '../../src/services/features');
const EXTRAS_DIRECTORY = join(__dirname, '../../src/webview/extras');

const text = (path: string): string => readFileSync(path, 'utf8');

/** The `[ ... ]` list that follows a declaration, so a name in an import line does not count. */
function listAfter(source: string, declaration: string): string {
  const start = source.indexOf(declaration);
  expect(start, `${declaration} is declared`).toBeGreaterThanOrEqual(0);
  return source.slice(source.indexOf('[', start), source.indexOf('];', start));
}

function exportedName(file: string, pattern: RegExp): string {
  const name = pattern.exec(text(file))?.[1];
  expect(name, `${file} exports one name`).toBeDefined();
  return name ?? '';
}

describe('a finished feature is wired in', () => {
  const registry = text(join(__dirname, '../../src/services/register-features.ts'));
  const listed = listAfter(registry, 'const FEATURES');
  const files = readdirSync(FEATURES_DIRECTORY).filter((name) => name.endsWith('-feature.ts'));

  it('finds the feature files at all', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it.each(files)('registers %s in register-features.ts', (file) => {
    const name = exportedName(join(FEATURES_DIRECTORY, file), /export const (register\w+)/u);

    expect(registry).toContain(`from './features/${file.replace('.ts', '')}'`);
    expect(listed).toMatch(new RegExp(`\\b${name}\\b`, 'u'));
  });
});

describe('a panel extra is loaded', () => {
  const chatExtras = text(join(__dirname, '../../src/webview/chat-extras.ts'));
  const listed = listAfter(chatExtras, 'export const CHAT_EXTRAS');
  const files = readdirSync(EXTRAS_DIRECTORY).filter((name) => name.endsWith('-extra.ts'));

  it('finds the extra files at all', () => {
    expect(files.length).toBeGreaterThan(8);
  });

  it.each(files)('lists %s in CHAT_EXTRAS', (file) => {
    const name = exportedName(join(EXTRAS_DIRECTORY, file), /export const (\w+Extra)\b/u);

    expect(listed).toMatch(new RegExp(`\\b${name}\\b`, 'u'));
  });
});
