import { describe, expect, it } from 'vitest';

import { OneShotCapabilityIssuer } from '../../src/core/policy-v2';

const secret = new Uint8Array(32).fill(7);

const requestPayload = {
  runId: 'run-1',
  invocationHash: `sha256:${'a'.repeat(64)}`,
  mode: 'AUTONOMOUS_SCOPED',
  risk: 'R1',
  effect: 'workspace-write',
  scope: {
    accountId: 'account-1',
    backendOrigin: 'https://claw.local',
    workspaceId: 'workspace-1',
    targetId: 'target:workspace',
    root: 'D:/workspace',
  },
  workspaceTrusted: true,
  userPresent: true,
  reversible: true,
  subject: {
    tool: 'workspace.files',
    operation: 'apply',
    paths: ['src/app.ts'],
  },
};

/** A clock the test fully controls, so expiry and pruning are deterministic. */
function fakeClock(startMs: number) {
  let current = startMs;
  return {
    now: () => current,
    advance: (deltaMs: number) => {
      current += deltaMs;
    },
  };
}

describe('OneShotCapabilityIssuer', () => {
  it('refuses a replayed token exactly as before (fail-closed, unchanged behavior)', () => {
    const clock = fakeClock(1_000_000);
    const issuer = new OneShotCapabilityIssuer(secret, clock.now);
    const token = issuer.issue(requestPayload, 60_000);

    const first = issuer.consume(token, requestPayload);
    expect(first.request.runId).toBe(requestPayload.runId);

    expect(() => issuer.consume(token, requestPayload)).toThrow(
      'Capability token was already consumed',
    );
    // Replaying again still refuses it: consuming never un-refuses a token.
    expect(() => issuer.consume(token, requestPayload)).toThrow(
      'Capability token was already consumed',
    );
  });

  it('prunes a consumed entry once its own expiry has passed, bounding memory', () => {
    const clock = fakeClock(2_000_000);
    const issuer = new OneShotCapabilityIssuer(secret, clock.now);

    // Consume a short-lived token; its bookkeeping entry is now in `consumed`.
    const shortLived = issuer.issue(requestPayload, 1_000);
    issuer.consume(shortLived, requestPayload);
    expect(issuer.size()).toBe(1);

    // Move well past that token's own expiry, then drive many more
    // consume() calls (each with its own fresh, still-valid token) to prove
    // the prune-on-write actually runs rather than merely tolerating a
    // one-off call.
    clock.advance(10_000);
    for (let i = 0; i < 25; i += 1) {
      const runId = `run-${String(i)}`;
      const token = issuer.issue({ ...requestPayload, runId }, 60_000);
      issuer.consume(token, { ...requestPayload, runId });
    }

    // The long-expired first entry was pruned; only the still-valid, more
    // recent entries remain tracked (bounded, not unboundedly growing).
    expect(issuer.size()).toBe(25);
  });
});
