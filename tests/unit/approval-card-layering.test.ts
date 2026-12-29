import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const chatCssPath = fileURLToPath(new URL('../../media/chat.css', import.meta.url));

/**
 * Returns the declarations of the `#approvalPanel` rule block that sets
 * `position: static`, or null when no such block exists.
 */
function readStaticApprovalPanelBlock(): string | null {
  const css = readFileSync(chatCssPath, 'utf8');
  const blockPattern = /#approvalPanel\s*\{([^}]*)\}/gu;

  for (const match of css.matchAll(blockPattern)) {
    const body = match[1];
    if (body !== undefined && /position\s*:\s*static\s*;/u.test(body)) {
      return body;
    }
  }

  return null;
}

describe('approval card layering', () => {
  it('drops the inherited z-index while the card is a flex item in the transcript', () => {
    const block = readStaticApprovalPanelBlock();

    expect(block, 'no #approvalPanel block declares position: static').not.toBeNull();
    expect(block).toMatch(/z-index\s*:\s*auto\s*;/u);
  });
});
