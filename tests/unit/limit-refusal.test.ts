import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { billingPageForBackend, billingPageUrl } from '../../src/core/billing-link';
import { describeLimitRefusal, limitRefusal, refusalCodeOf } from '../../src/core/limit-refusal';
import { classifyHttpFailure, limitKind } from '../../src/core/retry-classifier';
import { RuntimeHttpError } from '../../src/headless/runtime-http-error';

/** Every refusal code the platform sends for a quota, a plan limit or credit. */
const SERVER_CODES: readonly (readonly [code: string, action: string])[] = [
  ['QUOTA_DAILY_EXCEEDED', 'upgrade'],
  ['QUOTA_WEEKLY_EXCEEDED', 'upgrade'],
  ['QUOTA_MONTHLY_EXCEEDED', 'upgrade'],
  ['QUOTA_BILLING_PERIOD_EXCEEDED', 'upgrade'],
  ['PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED', 'upgrade'],
  ['PLAN_DAILY_CHAT_LIMIT_EXCEEDED', 'upgrade'],
  ['PLAN_CALL_LIMIT_EXCEEDED', 'upgrade'],
  ['PLAN_TRIAL_EXPIRED', 'upgrade'],
  ['FEATURE_TRIAL_EXHAUSTED', 'upgrade'],
  ['FEATURE_LIMIT_EXCEEDED', 'upgrade'],
  ['RUNTIME_QUOTA_EXCEEDED', 'upgrade'],
  ['PROVIDER_COST_BUDGET_EXCEEDED', 'upgrade'],
  ['PAYG_CREDIT_EXHAUSTED', 'top-up'],
  ['PAYG_INSUFFICIENT_CREDIT', 'top-up'],
  ['PAYG_PROMPT_TOO_EXPENSIVE', 'top-up'],
  ['PAYG_COMPARE_CREDIT_INSUFFICIENT', 'top-up'],
  ['PAYG_FREE_ALLOWANCE_EXHAUSTED', 'upgrade-or-top-up'],
  ['PAYG_MODEL_NOT_IN_FREE_ALLOWANCE', 'upgrade-or-top-up'],
  ['PAYG_CAP_TOO_LOW', 'none'],
  // Our own gaps: buying credit does not fix either, so no purchase is offered.
  ['PAYG_MODEL_UNPRICED', 'none'],
  ['PAYG_PRICING_UNAVAILABLE', 'none'],
];

describe('limitRefusal', () => {
  it.each(SERVER_CODES)('knows %s and offers %s', (code, action) => {
    const refusal = limitRefusal(code);

    expect(refusal?.action).toBe(action);
    const sentence = describeLimitRefusal(code);
    expect(sentence).toContain(code);
    expect(sentence).not.toMatch(/rate limit|busy|permission|denied/iu);
  });

  it.each([
    undefined,
    '',
    'CLOUD_PROVIDER_UNAVAILABLE',
    'RUNTIME_ADMISSION_DENIED',
    'PROVIDER_RATE_LIMITED',
    'PROVIDER_CREDIT_EXHAUSTED',
    'MODEL_NOT_ALLOWED_FOR_PLAN',
    'ECONNRESET',
  ])('does not call %s a limit', (code) => {
    expect(limitRefusal(code)).toBeUndefined();
  });

  it.each([
    'QUOTA_DAILY_EXCEEDED',
    'QUOTA_WEEKLY_EXCEEDED',
    'QUOTA_MONTHLY_EXCEEDED',
    'QUOTA_BILLING_PERIOD_EXCEEDED',
    'PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED',
    'PLAN_DAILY_CHAT_LIMIT_EXCEEDED',
    'PLAN_TRIAL_EXPIRED',
    'RUNTIME_QUOTA_EXCEEDED',
    // The plan's monthly usage limit: the server refuses every model once it is reached.
    'PROVIDER_COST_BUDGET_EXCEEDED',
  ])('marks %s as account wide: no other model can help', (code) => {
    expect(limitRefusal(code)).toMatchObject({ kind: 'plan', accountWide: true });
  });

  it('does not mark a per-request or credit refusal as account wide', () => {
    expect(limitRefusal('PLAN_CALL_LIMIT_EXCEEDED')?.accountWide).toBe(false);
    expect(limitRefusal('PAYG_CREDIT_EXHAUSTED')?.accountWide).toBe(false);
  });
});

describe('limitKind by status', () => {
  it.each([
    [402, 'PAYG_CREDIT_EXHAUSTED', 'credit'],
    [402, 'PLAN_CALL_LIMIT_EXCEEDED', 'plan'],
    [429, 'QUOTA_WEEKLY_EXCEEDED', 'plan'],
    [429, 'PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED', 'plan'],
    [403, 'PLAN_TRIAL_EXPIRED', 'plan'],
  ])('reads HTTP %i %s as a %s limit', (status, code, kind) => {
    expect(limitKind(status, code)).toBe(kind);
  });

  it('is not a limit on another status', () => {
    expect(limitKind(500, 'QUOTA_WEEKLY_EXCEEDED')).toBeUndefined();
    expect(limitKind(401, 'PAYG_CREDIT_EXHAUSTED')).toBeUndefined();
  });

  it('never retries a quota 429', () => {
    expect(
      classifyHttpFailure({ status: 429, detail: '', code: 'QUOTA_MONTHLY_EXCEEDED' }),
    ).toEqual({ retry: false });
  });
});

describe('refusalCodeOf', () => {
  it('reads the code from each error shape the clients raise', () => {
    expect(refusalCodeOf({ refusalCode: 'QUOTA_DAILY_EXCEEDED' })).toBe('QUOTA_DAILY_EXCEEDED');
    expect(refusalCodeOf({ metadata: { code: 'PAYG_CREDIT_EXHAUSTED' } })).toBe(
      'PAYG_CREDIT_EXHAUSTED',
    );
    expect(
      refusalCodeOf(new RuntimeHttpError('/x', 429, '', undefined, 'QUOTA_WEEKLY_EXCEEDED')),
    ).toBe('QUOTA_WEEKLY_EXCEEDED');
  });

  it('ignores a code that is not a limit, and anything that is not an error', () => {
    expect(refusalCodeOf({ code: 'ECONNRESET' })).toBeUndefined();
    expect(refusalCodeOf(new Error('mentions QUOTA_DAILY_EXCEEDED in text'))).toBeUndefined();
    expect(refusalCodeOf(undefined)).toBeUndefined();
    expect(refusalCodeOf('QUOTA_DAILY_EXCEEDED')).toBeUndefined();
    expect(refusalCodeOf({ metadata: null })).toBeUndefined();
  });
});

describe('the billing page link', () => {
  it('is the web app billing page for the configured frontend', () => {
    expect(billingPageUrl('https://claw-ai.co')).toBe('https://claw-ai.co/billing');
    expect(billingPageUrl('https://claw.local/')).toBe('https://claw.local/billing');
    expect(billingPageUrl('https://host.example/claw')).toBe('https://host.example/claw/billing');
  });

  it('refuses a frontend URL that is not a web address', () => {
    expect(billingPageUrl('javascript:alert(1)')).toBeUndefined();
    expect(billingPageUrl('not a url')).toBeUndefined();
  });

  it('is derived from the API address for the CLI, and never guessed for a local port', () => {
    expect(billingPageForBackend('https://claw-ai.co/api/v1')).toBe('https://claw-ai.co/billing');
    expect(billingPageForBackend('http://localhost:4000/api/v1')).toBeUndefined();
    expect(billingPageForBackend('http://127.0.0.1:4000/api/v1')).toBeUndefined();
    expect(billingPageForBackend('nonsense')).toBeUndefined();
  });
});

describe('the settings behind the billing link and the heartbeat', () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
    contributes: { configuration: unknown };
  };
  const sections = [manifest.contributes.configuration].flat() as {
    properties: Record<string, { scope?: string }>;
  }[];
  const properties = Object.assign({}, ...sections.map((section) => section.properties)) as Record<
    string,
    { scope?: string }
  >;

  it.each([
    'clawAI.backendUrl',
    'clawAI.backendEnvironment',
    'clawAI.backendCustomUrl',
    'clawAI.frontendEnvironment',
    'clawAI.frontendCustomUrl',
  ])('%s is machine scoped, so a repository cannot set it', (key) => {
    expect(properties[key]?.scope).toBe('machine');
  });
});
