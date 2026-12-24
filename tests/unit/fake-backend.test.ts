import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  runtimeMutationAckSchema,
  runtimeStartAckSchema,
} from '../../src/backend/backend-client.types';
import {
  refreshResultSchema,
  usageSchema,
  vscodeAuthorizationInitResultSchema,
} from '../../src/backend/contracts';
import {
  authUserSchema,
  connectorModelSchema,
  entitlementsSchema,
  messageSchema,
  runtimeProtocolWireDescriptorSchema,
} from '../../src/backend/contracts';
import {
  createRuntimeSnapshot,
  reduceRuntimeEvent,
} from '../../src/core/runtime/runtime-event-reducer';
import { parseRuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import { answerFor, createFakeState, runFrames } from '../vscode-e2e/fake-backend';

import type { FakeReply } from '../vscode-e2e/fake-backend';

function ask(
  state: ReturnType<typeof createFakeState>,
  method: string,
  path: string,
  body?: unknown,
  search = '',
): { status: number; body: unknown } {
  const reply: FakeReply = answerFor({ method, path, search, body }, state);
  if ('stream' in reply) throw new Error('unexpected stream');
  return reply;
}

describe('the fake backend answers with shapes the extension accepts', () => {
  it('runs the authorization round trip, checking the PKCE verifier', () => {
    const state = createFakeState();
    const verifier = 'verifier-verifier-verifier-verifier';
    const challenge = createHash('sha256').update(verifier, 'utf8').digest('base64url');
    const init = ask(state, 'POST', '/auth/vscode/authorize/init', {
      callbackUri: 'http://127.0.0.1:1/auth/callback',
      state: 's',
      codeChallenge: challenge,
    });
    expect(
      vscodeAuthorizationInitResultSchema.parse(init.body).requestId.length,
    ).toBeGreaterThanOrEqual(32);
    expect(state.init?.callbackUri).toBe('http://127.0.0.1:1/auth/callback');

    state.codes.set('code-1', challenge);
    const exchanged = ask(state, 'POST', '/auth/vscode/authorize/exchange', {
      code: 'code-1',
      codeVerifier: verifier,
    });
    expect(refreshResultSchema.parse(exchanged.body).tokens.accessToken.length).toBeGreaterThan(0);
    expect(
      ask(state, 'POST', '/auth/vscode/authorize/exchange', {
        code: 'code-1',
        codeVerifier: 'wrong',
      }).status,
    ).toBe(400);
  });

  it('serves the account and catalog reads', () => {
    const state = createFakeState();
    authUserSchema.parse(ask(state, 'GET', '/auth/me').body);
    entitlementsSchema.parse(ask(state, 'GET', '/auth/me/entitlements').body);
    usageSchema.parse(ask(state, 'GET', '/auth/me/usage').body);
    refreshResultSchema.parse(ask(state, 'POST', '/auth/refresh').body);
    const models = (ask(state, 'GET', '/connectors/available-models').body as unknown[]).map(
      (model) => connectorModelSchema.parse(model),
    );
    expect(models.map((model) => model.displayName)).toContain('Fake Claude');
    runtimeProtocolWireDescriptorSchema.parse(ask(state, 'GET', '/agent/runtime/protocol').body);
  });

  it('starts a run, acknowledges commands and replies to a plain message', () => {
    const state = createFakeState('plain');
    const start = runtimeStartAckSchema.parse(
      ask(state, 'POST', '/chat-messages/runtime/runs', {}).body,
    );
    expect(start.runId).toBe('run-fake-0001');
    runtimeMutationAckSchema.parse(
      ask(state, 'POST', `/chat-messages/runtime/runs/${start.runId}/results`).body,
    );
    expect(
      messageSchema.parse(ask(state, 'POST', '/chat-messages', { threadId: 't' }).body).content,
    ).toBe('plain');
  });

  it('answers an unknown route with a 404 the request log can show', () => {
    expect(ask(createFakeState(), 'GET', '/nothing/here').status).toBe(404);
  });

  it('streams frames the real event reducer accepts and ends with the answer', () => {
    const frames = runFrames('run-fake-0001', 'the scripted answer');
    let snapshot = createRuntimeSnapshot();
    for (const frame of frames) {
      const event = parseRuntimeEvent(JSON.parse(frame.slice('data: '.length)));
      snapshot = reduceRuntimeEvent(snapshot, event);
    }
    expect(snapshot.runs['run-fake-0001']?.status).toBe('completed');
    expect(frames[2]).toContain('the scripted answer');
  });
});
