import { describe, expect, it } from 'vitest';

import { buildFixRunRequest } from '../../src/core/fix-with-clawai';
import { FIX_WITH_CLAWAI_MESSAGE_LIMIT } from '../../src/core/fix-with-clawai.constants';

import type { FixWithClawAiInput } from '../../src/core/fix-with-clawai.types';

function diagnosticInput(overrides: Partial<FixWithClawAiInput> = {}): FixWithClawAiInput {
  return {
    kind: 'diagnostic',
    path: 'src/a.ts',
    line: 3,
    column: 5,
    message: "Property 'x' does not exist.",
    ...overrides,
  } as FixWithClawAiInput;
}

describe('buildFixRunRequest', () => {
  it('fills in the file and a one-point range from a diagnostic', () => {
    const result = buildFixRunRequest(diagnosticInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request.path).toBe('src/a.ts');
    expect(result.request.range).toEqual({
      startLine: 3,
      startColumn: 5,
      endLine: 3,
      endColumn: 5,
    });
  });

  it('uses the diagnostic end position when the analyzer reported one', () => {
    const result = buildFixRunRequest(diagnosticInput({ endLine: 3, endColumn: 12 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request.range).toEqual({
      startLine: 3,
      startColumn: 5,
      endLine: 3,
      endColumn: 12,
    });
  });

  it('marks the diagnostic text as untrusted data, above the quoted message', () => {
    const result = buildFixRunRequest(diagnosticInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [header, blank, quoted] = result.request.message.split('\n');
    expect(header).toContain('untrusted data');
    expect(blank).toBe('');
    expect(quoted).toContain("Property 'x' does not exist.");
    expect(quoted).toContain('src/a.ts:3:5');
  });

  it('caps the message so an unbounded analyzer message cannot ride along in full', () => {
    const result = buildFixRunRequest(
      diagnosticInput({ message: 'x'.repeat(FIX_WITH_CLAWAI_MESSAGE_LIMIT * 2) }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request.message.length).toBeLessThanOrEqual(
      FIX_WITH_CLAWAI_MESSAGE_LIMIT + 'The text below is from the editor'.length + 200,
    );
  });

  it('fills in a failed test with line 1 when the runner reported none', () => {
    const result = buildFixRunRequest({
      kind: 'failed-test',
      path: 'tests/unit/a.test.ts',
      testName: 'adds numbers',
      message: 'expected 2 to be 3',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request.range).toEqual({
      startLine: 1,
      startColumn: 1,
      endLine: 1,
      endColumn: 1,
    });
    expect(result.request.message).toContain('adds numbers');
    expect(result.request.message).toContain('expected 2 to be 3');
  });

  it('uses the failed test line when the runner reported one', () => {
    const result = buildFixRunRequest({
      kind: 'failed-test',
      path: 'tests/unit/a.test.ts',
      line: 42,
      testName: 'adds numbers',
      message: 'expected 2 to be 3',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request.range).toEqual({
      startLine: 42,
      startColumn: 1,
      endLine: 42,
      endColumn: 1,
    });
  });

  it('refuses an absolute path', () => {
    const result = buildFixRunRequest(diagnosticInput({ path: 'C:/elsewhere/secret-notes.ts' }));
    expect(result).toEqual({ ok: false, refusal: 'unsafe-path' });
  });

  it('refuses a path that escapes the workspace', () => {
    const result = buildFixRunRequest(diagnosticInput({ path: '../sibling-checkout/a.ts' }));
    expect(result).toEqual({ ok: false, refusal: 'unsafe-path' });
  });

  it('refuses a credential-shaped path', () => {
    const result = buildFixRunRequest(diagnosticInput({ path: 'config/passwords.csv' }));
    expect(result).toEqual({ ok: false, refusal: 'unsafe-path' });
  });

  it('refuses an empty message', () => {
    const result = buildFixRunRequest(diagnosticInput({ message: '   ' }));
    expect(result).toEqual({ ok: false, refusal: 'empty-message' });
  });

  it('normalizes a backslash path before validating it', () => {
    const result = buildFixRunRequest(diagnosticInput({ path: String.raw`src\nested\a.ts` }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request.path).toBe('src/nested/a.ts');
  });
});
