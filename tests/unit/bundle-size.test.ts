import { describe, expect, it } from 'vitest';

import {
  BUNDLE_SIZE_CEILINGS,
  bundlesOverCeiling,
  describeOverrun,
} from '../../scripts/bundle-size.mjs';

describe('bundle size ceilings', () => {
  it('names every bundle the package ships', () => {
    expect(Object.keys(BUNDLE_SIZE_CEILINGS).sort()).toEqual([
      'dist/extension.js',
      'dist/headless.mjs',
      'dist/playwright-runtime.js',
      'dist/sdk.mjs',
    ]);
  });

  it('passes bundles at or under their ceiling', () => {
    const sizes: Record<string, number> = {
      'a.js': 100,
      'b.js': 50,
    };
    const over = bundlesOverCeiling(
      '/root',
      { 'a.js': 100, 'b.js': 100 },
      (path: string) => sizes[path.replace(/^.*[\\/]/u, '')],
    );
    expect(over).toEqual([]);
  });

  it('reports the bundle that grew past its line', () => {
    const over = bundlesOverCeiling('/root', { 'a.js': 100, 'b.js': 100 }, (path: string) =>
      path.endsWith('a.js') ? 101 : 10,
    );
    expect(over).toEqual([{ file: 'a.js', bytes: 101, ceiling: 100 }]);
  });

  it('skips a bundle that is not built', () => {
    expect(bundlesOverCeiling('/root', { 'a.js': 1 }, () => undefined)).toEqual([]);
  });

  it('says what to do about it', () => {
    expect(
      describeOverrun({ file: 'dist/extension.js', bytes: 6_500_000, ceiling: 6_000_000 }),
    ).toBe('dist/extension.js is 6.50 MB, over its 6.00 MB ceiling (scripts/bundle-size.mjs)');
  });

  it('keeps the ceilings above what the last release weighed', () => {
    expect(BUNDLE_SIZE_CEILINGS['dist/extension.js']).toBeGreaterThan(3_813_308);
    expect(BUNDLE_SIZE_CEILINGS['dist/headless.mjs']).toBeGreaterThan(1_737_000);
    expect(BUNDLE_SIZE_CEILINGS['dist/playwright-runtime.js']).toBeGreaterThan(7_562_196);
  });
});
