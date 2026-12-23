import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { editorReadersExtra } from '../../src/webview/extras/editor-readers-extra';

const script = readFileSync(
  join(__dirname, '..', '..', 'media', 'extras', 'editor-readers.js'),
  'utf8',
);
const markup = editorReadersExtra.markup?.((message) => `[${message}]`) ?? '';

describe('editorReadersExtra', () => {
  it('draws a labelled button, hidden until its script places it', () => {
    expect(markup).toContain('<div id="editorReaders" hidden>');
    expect(markup).toContain('id="editorReadersAttach"');
    expect(markup).toContain('aria-label="[Attach from the editor]"');
  });

  it('only asks the host, and never writes markup or sends the message', () => {
    expect(script).toContain("post('editor-readers', { type: 'attach' })");
    expect(script).not.toMatch(/innerHTML|insertAdjacentHTML|submit\(|sendButton/u);
  });
});
