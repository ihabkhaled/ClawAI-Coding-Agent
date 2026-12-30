import { describe, expect, it, vi } from 'vitest';

import {
  RUNTIME_EFFECT_APPROVAL_KIND,
  type ApprovalRequestInput,
} from '../../src/core/approval-broker';
import { bypassableApprovals } from '../../src/core/bypass-permissions';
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

describe('Bypass still asks before destructive, administrator and production actions', () => {
  it.each(['destructive', 'elevation', 'production'] as const)('asks for %s', (effect) => {
    const decision = evaluatePolicyV2(
      request('BYPASS_PERMISSIONS', 'workspace.files', 'delete', effect, 'R4'),
    );
    expect(decision).toMatchObject({
      outcome: 'ask',
      code: 'R4_APPROVAL_REQUIRED',
      risk: 'R4',
      immutable: true,
    });
  });
});

describe('the second question a tool asks under Bypass', () => {
  const card = (risk: 'R3' | 'R4'): ApprovalRequestInput => ({
    kind: RUNTIME_EFFECT_APPROVAL_KIND,
    message: 'Write to the production database',
    title: 'Approval required',
    effect: {
      purpose: 'database-write',
      target: 'production',
      sideEffects: ['row-write'],
      reversibility: 'irreversible',
      risk,
    },
  });

  it('passes an R4 card to the real request', async () => {
    const asked = vi.fn(async () => true);
    const approvals = bypassableApprovals({ request: asked }, () => true);
    const input = card('R4');
    expect(await approvals.request(input)).toBe(true);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith(input, undefined, undefined);
  });

  it('auto-answers an R3 card', async () => {
    const asked = vi.fn(async () => false);
    const approvals = bypassableApprovals({ request: asked }, () => true);
    expect(await approvals.request(card('R3'))).toBe(true);
    expect(asked).not.toHaveBeenCalled();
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
