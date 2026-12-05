import { describe, expect, it } from 'vitest';

import { applyReviewGuidance } from '../../src/core/review-repo-guidance';
import { MAX_REVIEW_GUIDANCE_CHARS } from '../../src/core/review-repo-guidance.constants';

const requested = ['correctness', 'security', 'tests', 'performance'] as const;

describe('applyReviewGuidance', () => {
  it('changes nothing when there is no REVIEW.md', () => {
    const result = applyReviewGuidance(undefined, requested);
    expect(result).toEqual({ dimensions: requested, narrowed: false, ignoredTokens: [] });
  });

  it('changes nothing when REVIEW.md has no focus line', () => {
    const result = applyReviewGuidance('# Review notes\nBe thorough about edge cases.', requested);
    expect(result.narrowed).toBe(false);
    expect(result.dimensions).toEqual(requested);
  });

  it('narrows to the named dimensions, in canonical order', () => {
    const result = applyReviewGuidance('focus: performance, security', requested);
    expect(result.dimensions).toEqual(['security', 'performance']);
    expect(result.narrowed).toBe(true);
    expect(result.ignoredTokens).toEqual([]);
  });

  it('never widens past what was requested, and ignores an unknown dimension name', () => {
    const result = applyReviewGuidance('focus: security, style, documentation', [
      'security',
      'tests',
    ]);
    expect(result.dimensions).toEqual(['security']);
    expect(result.ignoredTokens).toEqual(['style', 'documentation']);
  });

  it('treats a focus line naming nothing requested as no directive at all', () => {
    const result = applyReviewGuidance('focus: style', ['security', 'tests']);
    expect(result.dimensions).toEqual(['security', 'tests']);
    expect(result.narrowed).toBe(false);
    expect(result.ignoredTokens).toEqual(['style']);
  });

  it('ignores a REVIEW.md over the size cap rather than parsing it partially', () => {
    const oversized = `focus: security\n${'x'.repeat(MAX_REVIEW_GUIDANCE_CHARS)}`;
    const result = applyReviewGuidance(oversized, requested);
    expect(result.dimensions).toEqual(requested);
    expect(result.narrowed).toBe(false);
  });

  it('never grants a tool: the result carries nothing but a dimension list', () => {
    const result = applyReviewGuidance('focus: security\ntools: workspace.files, workspace.exec', [
      'security',
    ]);
    expect(Object.keys(result).sort()).toEqual(['dimensions', 'ignoredTokens', 'narrowed']);
    expect(result.dimensions).toEqual(['security']);
  });
});
