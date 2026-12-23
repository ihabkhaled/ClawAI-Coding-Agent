import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError, BackendSessionExpiredError } from '../../src/backend/backend-errors';
import {
  decideAgentConsent,
  fetchAgentTools,
  invokeAgentTool,
} from '../../src/backend/clawai-connections-client';

import { okResponse, REQUEST_ID, view } from './clawai-connections.helpers';

import type { IntegrationRequester } from '../../src/backend/integration-contracts';

function requester(answer: unknown): IntegrationRequester {
  return vi.fn((_path: string, schema: { parse: (value: unknown) => unknown }) =>
    Promise.resolve(schema.parse(answer)),
  ) as unknown as IntegrationRequester;
}

function failing(error: Error): IntegrationRequester {
  return vi.fn(() => Promise.reject(error));
}

describe('fetchAgentTools', () => {
  it('returns the tools of the signed-in user', async () => {
    const found = await fetchAgentTools(requester(view()));
    expect(found?.sources[0]?.tools.map((tool) => tool.name)).toEqual([
      'list_issues',
      'create_issue',
    ]);
  });

  it('hides the feature for an older server that has no such route', async () => {
    const found = await fetchAgentTools(failing(new BackendRequestError('Not Found', 404, false)));
    expect(found).toBeUndefined();
  });

  it('hides the feature when the plan has no plugins', async () => {
    expect(await fetchAgentTools(requester({ ...view(), planAllowed: false }))).toBeUndefined();
  });

  it('hides the feature when the answer does not parse', async () => {
    expect(await fetchAgentTools(requester({ planAllowed: true, sources: 'x' }))).toBeUndefined();
  });

  it('passes an ended session on, so the caller can sign in again', async () => {
    await expect(fetchAgentTools(failing(new BackendSessionExpiredError()))).rejects.toBeInstanceOf(
      BackendSessionExpiredError,
    );
  });

  it('drops fields the client does not know, and refuses a tool with a bad risk level', async () => {
    const answer = view();
    const [first] = answer.sources;
    const extra = { ...answer, secretField: 'x' };
    expect(Object.keys((await fetchAgentTools(requester(extra))) ?? {})).not.toContain(
      'secretField',
    );
    const broken = {
      ...answer,
      sources: [{ ...first, tools: [{ ...first?.tools[0], riskLevel: 'NONE' }] }],
    };
    expect(await fetchAgentTools(requester(broken))).toBeUndefined();
  });
});

describe('invokeAgentTool and decideAgentConsent', () => {
  it('posts the call to the one invoke route', async () => {
    const request = requester(okResponse('text'));
    const body = {
      installId: 'i',
      toolName: 'list_issues',
      args: { repo: 'a/b' },
      callId: 'vsc-call-0001',
      surface: 'vscode',
      tainted: true,
    };
    const answer = await invokeAgentTool(request, body);
    expect(answer.content).toBe('text');
    expect(request).toHaveBeenCalledWith('/plugins/invoke', expect.anything(), {
      method: 'POST',
      body,
    });
  });

  it('sends the decision for exactly one request id', async () => {
    const request = requester({ status: 'ALLOWED' });
    await decideAgentConsent(request, REQUEST_ID, 'ALLOW_ONCE', false);
    expect(request).toHaveBeenCalledWith(
      `/plugins/consent-requests/${REQUEST_ID}/decision`,
      expect.anything(),
      { method: 'POST', body: { choice: 'ALLOW_ONCE', confirmDestructive: false } },
    );
  });

  it('encodes a request id so it cannot change the path', async () => {
    const request = requester({});
    await decideAgentConsent(request, '../../x', 'DENY', false);
    expect(vi.mocked(request).mock.calls[0]?.[0]).toBe(
      '/plugins/consent-requests/..%2F..%2Fx/decision',
    );
  });
});
