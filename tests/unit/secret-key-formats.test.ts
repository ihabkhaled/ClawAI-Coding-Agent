import { describe, expect, it } from 'vitest';

import { redactText, vendorKeyPattern } from '../../src/core/redaction';
import {
  SECRET_KEY_FORMATS,
  globalSecretKeyFormats,
} from '../../src/core/secret-key-formats.constants';
import { findStagedSecret, textHoldsSecret } from '../../src/core/staged-secret-scan';
import { STAGED_SECRET_FORMAT_PATTERNS } from '../../src/core/staged-secret-scan.constants';
import {
  assemble,
  fakeAwsKeyId,
  fakeGithubPat,
  fakeGithubToken,
  fakeOpenAiKey,
  fakePemBegin,
  fakeSlackToken,
  fakeStripeKey,
} from '../helpers/fake-secrets';

/**
 * One sample per format in the shared list, built at run time so the source never
 * holds a complete secret shape. The list and this table must stay the same length:
 * a format added without a sample fails the first test.
 */
const SAMPLES: readonly (readonly [label: string, sample: string])[] = [
  ['armored private key', fakePemBegin('RSA')],
  ['AWS access key id', fakeAwsKeyId('ABCDEFGHIJKLMNOP')],
  ['GitHub token', fakeGithubToken('a'.repeat(36))],
  ['Slack token', fakeSlackToken('b', '1234567890-abcdef')],
  ['Stripe live key', fakeStripeKey('A'.repeat(20))],
  ['OpenAI or Anthropic key', fakeOpenAiKey('a'.repeat(40))],
  ['Google API key', assemble('AI', 'za', 'x'.repeat(35))],
  ['GitHub fine-grained token', fakeGithubPat('a'.repeat(22))],
  ['npm token', assemble('np', 'm_', 'a'.repeat(36))],
  ['GitLab token', assemble('gl', 'pat-', 'a'.repeat(20))],
  ['SendGrid key', assemble('S', 'G.', 'a'.repeat(16), '.', 'b'.repeat(16))],
  ['Stripe webhook secret', assemble('wh', 'sec_', 'a'.repeat(20))],
  ['Slack app token', assemble('xa', 'pp-1-', 'a'.repeat(20))],
  ['Google OAuth token', assemble('ya', '29.', 'a'.repeat(20))],
];

const added = (line: string): string =>
  ['--- a/x', '+++ b/x', '@@ -0,0 +1 @@', `+${line}`].join('\n');

describe('the shared key formats', () => {
  it('has one sample for every format in the list', () => {
    expect(SAMPLES).toHaveLength(SECRET_KEY_FORMATS.length);
  });

  it('is the list the staged scan reads', () => {
    expect(STAGED_SECRET_FORMAT_PATTERNS).toBe(SECRET_KEY_FORMATS);
  });

  it.each(SAMPLES)('hides and refuses %s alike', (_label, sample) => {
    const text = `please look at ${sample} and tell me what it is`;
    expect(redactText(text)).not.toContain(sample);
    expect(redactText(text)).toContain('[REDACTED]');
    expect(findStagedSecret(added(`const x = "${sample}";`))).toBeDefined();
  });

  it('hides the keys the old masker missed, bare in running text', () => {
    // Six kinds that only the staged list knew: npm, GitLab, Google API, Stripe live, SendGrid, Google OAuth.
    for (const [label, sample] of SAMPLES) {
      if (!/npm|GitLab|Google|Stripe live|SendGrid/u.test(label)) continue;
      expect(redactText(`pasted: ${sample}`), label).not.toContain(sample);
    }
  });

  it('keeps ordinary text readable', () => {
    const plain = 'the sk-learn package and a ghost_ town; npm install; SG.1 is short';
    expect(redactText(plain)).toBe(plain);
  });

  it('gives every format a global copy for replacing', () => {
    expect(globalSecretKeyFormats().every((pattern) => pattern.flags.includes('g'))).toBe(true);
    expect(vendorKeyPattern.flags).toContain('g');
  });

  it('keeps masking the short vendor shapes it always masked', () => {
    const short = fakeGithubToken('a'.repeat(20));
    expect(redactText(`token is ${short} ok`)).not.toContain(short);
  });
});

describe('textHoldsSecret', () => {
  it.each(SAMPLES)('refuses plain text holding %s', (_label, sample) => {
    expect(textHoldsSecret(`const a = 1;\nconst key = "${sample}";\n`)).toBe(true);
  });

  it('lets ordinary text through', () => {
    expect(textHoldsSecret('const total = items.length;\n// ++counter\n')).toBe(false);
  });

  it('reads a line that starts with two pluses as text, not as a diff header', () => {
    const sample = SAMPLES[1]?.[1] ?? '';
    expect(textHoldsSecret(`++${sample}`)).toBe(true);
  });
});
