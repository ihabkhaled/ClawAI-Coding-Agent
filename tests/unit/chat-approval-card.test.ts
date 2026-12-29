import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]): string =>
  readFileSync(join(__dirname, '..', '..', ...path), 'utf8');

/** Runs the real rule from `media/chat.js` for what a connection state hides. */
function hidesSignedInView(state: object): boolean {
  const source = /^function hidesSignedInView\([\s\S]*?^\}/mu.exec(read('media', 'chat.js'))?.[0];
  if (source === undefined) throw new Error('hidesSignedInView not found in chat.js');
  return runInNewContext(`${source}\nhidesSignedInView(state);`, { state }) as boolean;
}

describe('the inline approval card', () => {
  it('is a dialog that does not claim to be modal', () => {
    const card = /<section id="approvalPanel"[^>]*>/u.exec(
      read('src', 'webview', 'chat-markup.ts'),
    )?.[0];

    expect(card).toContain('role="dialog"');
    expect(card).not.toContain('aria-modal');
  });

  it('stays on screen while it waits and the panel is disconnected', () => {
    expect(hidesSignedInView({ connected: false, approvalRequest: { id: 'a' } })).toBe(false);
    expect(hidesSignedInView({ connected: false })).toBe(true);
    expect(hidesSignedInView({ connected: true })).toBe(false);
  });
});
