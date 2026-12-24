import { describe, expect, it } from 'vitest';

import { docsProblem } from '../../scripts/docs-with-code.mjs';

const code = 'src/extension.ts';

describe('documents move with code', () => {
  it('passes a commit that changes a document and says so', () => {
    const files = [code, 'docs/HEADLESS.md'];
    expect(docsProblem({ files, message: 'fix: x\n\nDocs: updated headless' })).toBeUndefined();
  });

  it('refuses a missing or a false Docs line', () => {
    expect(docsProblem({ files: [code], message: 'fix: x' })).toContain('no "Docs:" line');
    const claimed = docsProblem({ files: [code], message: 'fix: x\n\nDocs: updated headless' });
    expect(claimed).toContain('changes no document');
  });

  it('takes "none" only with a real reason', () => {
    expect(docsProblem({ files: [code], message: 'x\n\nDocs: none' })).toContain('three words');
    const message = 'x\n\nDocs: none - renamed one private variable';
    expect(docsProblem({ files: [code], message })).toBeUndefined();
  });

  it('asks nothing of a documents-only change or a dependency robot', () => {
    expect(docsProblem({ files: ['README.md'], message: 'docs: x' })).toBeUndefined();
    const robot = { files: ['package.json'], message: 'bump', author: 'dependabot[bot]' };
    expect(docsProblem(robot)).toBeUndefined();
  });
});
