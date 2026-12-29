import { describe, expect, it } from 'vitest';

import { evaluatePolicyV2, type PolicyRequest } from '../../src/core/policy-v2';

function request(
  paths: string[],
  overrides: Partial<PolicyRequest> & { tool?: string; operation?: string } = {},
): PolicyRequest {
  const { tool = 'workspace.files', operation = 'read', ...rest } = overrides;
  return {
    runId: 'run-1',
    invocationHash: `sha256:${'a'.repeat(64)}`,
    mode: 'ASK',
    risk: 'R0',
    effect: 'read',
    scope: {
      accountId: 'user-1',
      backendOrigin: 'https://claw.local',
      workspaceId: 'ws',
      targetId: 'target:workspace',
      root: '/ws',
    },
    workspaceTrusted: true,
    userPresent: true,
    reversible: true,
    subject: { tool, operation, paths, domains: [] },
    ...rest,
  };
}

const outcome = (value: PolicyRequest, project?: object): string =>
  evaluatePolicyV2(value, project).outcome;

describe('a read inside the workspace in Ask mode', () => {
  it.each([['src/app.ts'], ['.nvmrc'], ['src/secret-scanner.ts'], ['.env.example'], ['']])(
    'does not ask for %j',
    (path) => {
      expect(outcome(request([path]))).toBe('allow');
    },
  );

  it('asks for a knowledge lookup, which picks its own files', () => {
    expect(outcome(request([], { tool: 'knowledge.context', operation: 'task' }))).toBe('ask');
  });

  it.each([
    ['.env'],
    ['apps/api/.env.production'],
    ['certs/server.pem'],
    ['deploy/id_rsa'],
    ['server.key'],
    ['config/credentials.json'],
    ['secrets.yml'],
    ['.npmrc'],
  ])('still asks for the secret file %s', (path) => {
    expect(outcome(request([path]))).toBe('ask');
  });

  it.each([['../outside.txt'], ['/etc/passwd'], ['C:/Users/x/notes.txt'], ['src/../../x']])(
    'still asks for %s, outside the workspace',
    (path) => {
      expect(outcome(request([path]))).toBe('ask');
    },
  );

  it('asks when any one of several paths is secret', () => {
    expect(outcome(request(['src/app.ts', '.env']))).toBe('ask');
  });

  it('still asks when a written policy requires approval for reads', () => {
    expect(outcome(request(['src/app.ts']), { requireApproval: ['read'] })).toBe('ask');
  });

  it('still asks in Strict mode', () => {
    expect(outcome(request(['src/app.ts'], { mode: 'ENTERPRISE_LOCKED' }))).toBe('ask');
  });

  it('still asks for a network read, a terminal read and another tool', () => {
    expect(outcome(request([], { tool: 'browser.page', operation: 'open', risk: 'R2' }))).toBe(
      'ask',
    );
    expect(
      outcome(request([], { tool: 'workspace.editor', operation: 'terminal', risk: 'R3' })),
    ).toBe('ask');
    expect(outcome(request([], { tool: 'ssh.read', operation: 'hosts' }))).toBe('ask');
  });

  it('still asks before a write', () => {
    expect(
      outcome(
        request(['src/app.ts'], { operation: 'update', effect: 'workspace-write', risk: 'R1' }),
      ),
    ).toBe('ask');
  });
});

const withSubject = (value: PolicyRequest, extra: object): PolicyRequest =>
  ({ ...value, subject: { ...value.subject, ...extra } }) as PolicyRequest;

describe('what a path alone does not show', () => {
  it.each([['search'], ['glob']])(
    'asks before a %s, which picks files the card cannot see',
    (operation) => {
      expect(outcome(request([''], { operation }))).toBe('ask');
    },
  );

  it.each([['list'], ['stat']])('does not ask for %s of an ordinary folder', (operation) => {
    expect(outcome(request(['src'], { operation }))).toBe('allow');
  });

  it('asks when a call selects files by something other than a path', () => {
    expect(outcome(request([], { operation: 'stat' }))).toBe('ask');
  });

  it.each([['docs/contract.pdf'], ['notes/meeting.mp3'], ['clips/demo.mp4'], ['plan.docx']])(
    'asks before %s is sent out to be read',
    (path) => {
      expect(outcome(request([path]))).toBe('ask');
    },
  );

  it('asks for a file in a workspace folder that is not the selected one', () => {
    const value = request(['src/app.ts']);
    expect(outcome(withSubject(value, { otherRoot: true }))).toBe('ask');
  });
});
