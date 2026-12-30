import { describe, expect, it } from 'vitest';

import { ruleMatches, ruleMayReach } from '../../src/core/policy-rule-match';
import { evaluatePolicyV2, type PolicyRequest, type PolicySubject } from '../../src/core/policy-v2';
import { searchExclusion } from '../../src/core/searchable-path';

function request(
  mode: PolicyRequest['mode'],
  tool: string,
  operation: string,
  effect: PolicyRequest['effect'],
  risk: PolicyRequest['risk'],
): PolicyRequest {
  return {
    runId: 'run-1',
    invocationHash: `sha256:${'a'.repeat(64)}`,
    mode,
    risk,
    effect,
    scope: {
      accountId: 'u',
      backendOrigin: 'https://claw.local',
      workspaceId: 'ws',
      targetId: 'target:workspace',
      root: '/ws',
    },
    workspaceTrusted: true,
    userPresent: true,
    reversible: true,
    subject: { tool, operation, paths: [], domains: [] },
  };
}

const web = (mode: PolicyRequest['mode'], operation: string) =>
  evaluatePolicyV2(request(mode, 'workspace.web', operation, 'read', 'R2')).outcome;

describe('web search, by the owner answer', () => {
  it.each(['AUTO_EDIT', 'AUTONOMOUS_SCOPED'] as const)('does not ask in %s', (mode) => {
    expect(web(mode, 'search')).toBe('allow');
  });

  it.each(['ASK', 'ENTERPRISE_LOCKED'] as const)('still asks in %s', (mode) => {
    expect(web(mode, 'search')).toBe('ask');
  });

  it('leaves fetching a page as it was', () => {
    expect(web('AUTO_EDIT', 'fetch')).toBe('ask');
  });
});

describe('paid media, by the owner answer', () => {
  it.each(['image', 'audio', 'video'])('asks before %s even under Bypass', (operation) => {
    const decision = evaluatePolicyV2(
      request('BYPASS_PERMISSIONS', 'workspace.create-media', operation, 'network-write', 'R3'),
    );
    expect(decision).toMatchObject({ outcome: 'ask', immutable: true });
  });

  it('makes a plain file freely under Bypass', () => {
    const decision = evaluatePolicyV2(
      request('BYPASS_PERMISSIONS', 'workspace.create-file', 'create', 'network-write', 'R3'),
    );
    expect(decision.outcome).toBe('allow');
  });
});

describe('a written rule about reading, and a folder search', () => {
  const rule = { operation: 'read', pathGlob: 'hr/**', outcome: 'deny', reason: 'no' } as const;
  const subject = (operation: string, path: string): PolicySubject => ({
    tool: 'workspace.files',
    operation,
    paths: [path],
    domains: [],
  });

  it.each(['search', 'glob'])('covers %s too', (operation) => {
    expect(ruleMatches(rule, subject(operation, 'hr/pay.csv'))).toBe(true);
    expect(ruleMayReach(rule, subject(operation, ''))).toBe(true);
    expect(searchExclusion({ rules: [rule] }, undefined)('hr/pay.csv')).toBe(true);
  });

  it('does not let a rule about writing hide files from a search', () => {
    const written = { ...rule, operation: 'write' };
    expect(searchExclusion({ rules: [written] }, undefined)('hr/pay.csv')).toBe(false);
  });
});
