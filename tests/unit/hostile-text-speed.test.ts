import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseDeepLink } from '../../src/core/deep-link';
import { findMentionedPaths } from '../../src/core/file-range-reference';
import { isCloudMetadataHost, isPublicUrlHost } from '../../src/core/network-address';
import { parseNotebook } from '../../src/core/notebook-document';
import { redactText } from '../../src/core/redaction';
import { worktreeSlug } from '../../src/core/session-worktree';
import { findStagedSecret } from '../../src/core/staged-secret-scan';
import { isSensitiveWorkspacePath } from '../../src/core/workspace-path-policy';
import { workspaceGitFacts } from '../../src/infrastructure/workspace-git-facts';
import { normalizedHost } from '../../src/sdk/browser-tool-url';
import { summaryFailed } from '../../src/sdk/code-gates-parse-tests';
import { redactRemoteUrls } from '../../src/sdk/git-tools-remotes-list';
import { termsOf } from '../../src/sdk/knowledge-search';
import { parseExplicitRunScope } from '../../src/services/runtime-explicit-scope';
import { assemble } from '../helpers/fake-secrets';

/**
 * A file, a web page, a repository or a command can put anything into the text
 * the agent reads, and these functions run on the editor's own thread. Each
 * input here made a pattern take quadratic time: seconds at this size, and the
 * whole editor frozen for minutes at a few times this size. Linear code takes
 * milliseconds, so the budget is wide enough for a busy build machine.
 */
const SIZE = 200_000;
const BUDGET_MS = 1_000;

/** A PEM marker line, built at run time so the source holds no key shape (RULES 14a). */
const keyLine = (edge: string, label: string): string =>
  assemble('-----', edge, ' ', label, '-----');

const repeat = (unit: string): string => unit.repeat(Math.ceil(SIZE / unit.length));

const took = (run: () => unknown): number => {
  const started = performance.now();
  run();
  return performance.now() - started;
};

let repository = '';

beforeAll(() => {
  repository = mkdtempSync(path.join(tmpdir(), 'claw-hostile-repo-'));
  mkdirSync(path.join(repository, '.git'));
  writeFileSync(path.join(repository, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(
    path.join(repository, '.git', 'config'),
    `[remote "origin"]\n\turl = a${repeat(' ')}b\n${repeat('\n')}`,
  );
});

afterAll(() => {
  rmSync(repository, { recursive: true, force: true });
});

describe('text written by someone else cannot freeze the editor', () => {
  it.each([
    ['dotted words, as in a long file name list', repeat('a.')],
    ['one environment-style name that never ends', repeat('token_')],
    ['token starts that never become a token', repeat('eyJ-')],
    ['key headers with no end', repeat(`${keyLine('BEGIN', 'PRIVATE KEY')}\n`)],
    ['scheme separators', repeat('://')],
    ['a long scheme', `${repeat('a')}://x`],
    ['proxy errors repeated on one line', repeat('socket connection to proxies: ')],
    ['proxy errors that name nothing', repeat('socket connection to proxies: \n')],
  ])('hides secrets in %s quickly', (_label, text) => {
    expect(took(() => redactText(text))).toBeLessThan(BUDGET_MS);
  });

  it.each([
    ['token starts in a staged line', () => findStagedSecret(`+${repeat('eyJ-')}`)],
    ['a mention followed by dots', () => findMentionedPaths(`@a${repeat('.')}x`)],
    [
      'a long word in a prompt scope',
      () => parseExplicitRunScope(`ONE FILE ONLY: a.ts at most one read ${repeat('a')}`),
    ],
    [
      'closing brackets in a prompt scope',
      () => parseExplicitRunScope(`at most one read ONE FILE ONLY: ${repeat(')')}x`),
    ],
    ['dots in a host name', () => normalizedHost(`${repeat('.')}x`)],
    ['dots in a path segment', () => isSensitiveWorkspacePath(`a/${repeat('. ')}x`)],
    ['dashes in a branch name', () => worktreeSlug(repeat('a--'))],
    ['slashes in a link', () => parseDeepLink(`x${repeat('/')}y`, '')],
    ['digits in a test summary line', () => summaryFailed(`      Tests  ${repeat('0')}`)],
    ['one long word in a remote listing', () => redactRemoteUrls(repeat('a'))],
    ['a long word in a knowledge question', () => termsOf(repeat('a'))],
    ['blank lines in a notebook', () => parseNotebook(`{"cells":[],"nbformat":4}${repeat('\n')}`)],
    ['a git config full of spaces and lines', () => workspaceGitFacts(repository)],
  ])('reads %s quickly', (_label, run) => {
    expect(took(run)).toBeLessThan(BUDGET_MS);
  });
});

describe('the commit scan finds signed web tokens as before', () => {
  const signed = assemble(
    'eyJ',
    'hbGciOiJIUzI1',
    '.',
    'eyJ',
    'zdWIiOiIxMjM0',
    '.',
    'c2lnbmF0dXJlMTIz',
  );

  it.each([`+const t = '${signed}';`, `+id-${signed}`, `+a.${signed}`])('blocks %s', (line) => {
    expect(findStagedSecret(line)).toBe(signed);
  });

  it.each([
    '+eyJhbGciOiJIUzI1.notAHeader123.c2lnbmF0dXJlMTIz',
    '+eyJhbGci.eyJzdWIi.short',
    '+keyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.c2lnbmF0dXJlMTIz',
  ])('does not block %s', (line) => {
    expect(findStagedSecret(line)).toBeUndefined();
  });
});

describe('secret hiding finds the same secrets as before', () => {
  const header = keyLine('BEGIN', 'RSA PRIVATE KEY');
  const footer = keyLine('END', 'RSA PRIVATE KEY');

  it('hides each whole key block and keeps the text around it', () => {
    const text = `a\n${header}\nAAAA\n${footer}\nb\n${header}\nBBBB\n${footer}\nc`;

    expect(redactText(text)).toBe('a\n[REDACTED]\nb\n[REDACTED]\nc');
  });

  it('hides everything after a header that has no end', () => {
    const text = `a\n${header}\nAAAA\n${footer}\nb\n${header}\nBBBB\nCCCC`;

    expect(redactText(text)).toBe('a\n[REDACTED]\nb\n[REDACTED]');
  });

  const token = assemble('eyJ', 'hbGciOiJI', '.', 'eyJzdWIiOiIx', '.', 'c2lnbmF0dXJl');

  it.each([
    ['alone', token, '[REDACTED]'],
    ['after a dash', `id-${token} done`, 'id-[REDACTED] done'],
    ['after a dot', `x.${token}!`, 'x.[REDACTED]!'],
    ['before more dots', `${token}.tail`, '[REDACTED].tail'],
    ['two in one run', `${token}.${token}`, '[REDACTED].[REDACTED]'],
  ])('hides a web token %s', (_label, text, expected) => {
    expect(redactText(text)).toBe(expected);
  });

  it.each([
    'eyJhb.short.c2lnbmF0dXJl',
    'keyJhbGciOiJI.eyJzdWI',
    'aeyJhbGciOiJI.eyJzdWIiOiIx.c2lnbmF0',
  ])('does not hide %s, which is not a token', (text) => {
    expect(redactText(text)).toBe(text);
  });

  it.each([
    ['https://user:pw@host/x', 'https://[REDACTED]@host/x'],
    ['git+ssh://abc@host', 'git+ssh://[REDACTED]@host'],
    [`${'s'.repeat(80)}://u:p@h`, `${'s'.repeat(80)}://[REDACTED]@h`],
  ])('hides the user part of %s', (text, expected) => {
    expect(redactText(text)).toBe(expected);
  });

  it('hides a value after a long environment-style name', () => {
    const name = `AWS_SECRET_ACCESS_KEY${'_PART'.repeat(30)}`;

    expect(redactText(`${name}=abc123def456`)).toBe(`${name}=[REDACTED]`);
  });
});

describe('a very long host name cannot freeze the address check', () => {
  it.each([`a${repeat('.')}`, repeat('a.'), `[${repeat(':')}]`, `fe80::1%${repeat('a')}`])(
    'judges %#',
    (host) => {
      expect(took(() => [isPublicUrlHost(host), isCloudMetadataHost(host)])).toBeLessThan(
        BUDGET_MS,
      );
    },
  );
});
