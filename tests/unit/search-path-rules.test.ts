import { describe, expect, it } from 'vitest';

import { ruleMayReach } from '../../src/core/policy-rule-match';
import { searchExclusion } from '../../src/core/searchable-path';

import type { PolicySubject } from '../../src/core/policy-v2';

const rule = { pathGlob: 'src/private/**', outcome: 'deny', reason: 'no' } as const;
const subject = (operation: string): PolicySubject => ({
  tool: 'workspace.files',
  operation,
  paths: [''],
  domains: [],
});

describe('a written path rule and a folder search', () => {
  it.each(['search', 'glob'])('may reach files a %s goes through', (operation) => {
    expect(ruleMayReach(rule, subject(operation))).toBe(true);
  });

  it('is left to the path match for a named file', () => {
    expect(ruleMayReach(rule, subject('read'))).toBe(false);
  });

  it('keeps denied files out of the results, from the project or an organization', () => {
    const hidden = searchExclusion({ rules: [rule] }, { rules: [{ ...rule, pathGlob: 'hr/**' }] });
    expect(hidden('src/private/a.ts')).toBe(true);
    expect(hidden('hr/pay.csv')).toBe(true);
    expect(hidden('src/app.ts')).toBe(false);
  });

  it('hides everything when the organization rules cannot be read', () => {
    expect(searchExclusion({ rules: [] }, { rules: 'nonsense' })('src/app.ts')).toBe(true);
  });
});
