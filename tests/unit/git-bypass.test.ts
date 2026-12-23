import { describe, expect, it } from 'vitest';

import { assertNoHookBypass } from '../../src/core/git-bypass';

describe('assertNoHookBypass', () => {
  it.each<[string, Record<string, unknown>]>([
    ['commit', { noVerify: true }],
    ['commit', { 'no-verify': 'true' }],
    ['commit', { verify: false }],
    ['commit', { flags: '--no-verify' }],
    ['commit', { flags: ['--allow-empty', '--no-verif'] }],
    ['commit', { flags: ['-n'] }],
    ['commit', { options: '-anm' }],
    ['push', { args: ['--no-verify'] }],
    ['merge', { extra: { flags: ['--no-verify'] } }],
    ['commit', { config: ['core.hooksPath=/dev/null'] }],
    ['commit', { config: { 'core.hooksPath': '' } }],
    ['commit', { hooksPath: 'none' }],
    ['commit', { env: { HUSKY: 0 } }],
    ['commit', { env: 'HUSKY=0' }],
    ['commit', { env: { HUSKY_SKIP_HOOKS: '1' } }],
    ['commit', { env: ['LEFTHOOK=0'] }],
    ['commit', { env: 'SKIP=eslint' }],
  ])('refuses %s with %j', (operation, args) => {
    expect(() => {
      assertNoHookBypass(operation, { message: 'x', ...args });
    }).toThrow(/never bypasses/u);
  });

  it.each<[string, Record<string, unknown>]>([
    ['commit', { message: 'docs: why --no-verify and HUSKY=0 are refused', body: '-n' }],
    ['add', { paths: ['docs/core.hooksPath.md'] }],
    ['push', { branch: 'fix/no-verify' }],
    ['commit', { message: 'x', noVerify: false, verify: true, timeoutSeconds: 60 }],
    ['push', { flags: ['-n'] }],
    ['commit', { message: 'x', amend: false, noVerify: undefined }],
  ])('leaves %s with %j alone', (operation, args) => {
    expect(() => {
      assertNoHookBypass(operation, args);
    }).not.toThrow();
  });

  it('refuses nesting too deep to read, and does not hang on a cycle', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    expect(() => {
      assertNoHookBypass('commit', { options: cyclic });
    }).toThrow(/never bypasses/u);
  });
});
