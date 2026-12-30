import { describe, expect, it } from 'vitest';

import {
  runtimeChatFallback,
  runtimePromptFallback,
} from '../../src/core/runtime/runtime-chat-route';
import {
  RUNTIME_START_PROMPT_BYTES,
  RUNTIME_START_PROMPT_RESERVE_BYTES,
} from '../../src/core/runtime/runtime-chat-route.constants';
import { runtimeProtocolFallback } from '../../src/core/runtime/runtime-negotiation';

import type { RuntimeChatRouteInput } from '../../src/core/runtime/runtime-chat-route.types';

const usable: RuntimeChatRouteInput = {
  protocol: {
    mode: 'runtime-v2',
    version: '2.0',
    descriptor: {
      startFields: { chatTurn: true },
      versions: ['2.0'],
      preferred: '2.0',
      transports: ['sse'],
      features: { capabilityManifest: true, orderedRunEvents: true, toolExecution: true },
      limits: { maxActiveRuns: 8, maxEventBytes: 1_048_576 },
    },
  },
  manifest: { targets: [{ capabilities: ['workspace.files'] }] } as never,
  contextMode: 'none',
  readiness: { hasActiveFile: false, hasSelection: false, hasWorkspace: false, trusted: true },
  researchMode: undefined,
  routingMode: 'AUTO',
};

describe('which chat turns a V2 run start can carry', () => {
  it('carries a plain turn with automatic routing or one chosen model', () => {
    expect(runtimeChatFallback(usable)).toBeUndefined();
    expect(runtimeChatFallback({ ...usable, routingMode: 'MANUAL_MODEL' })).toBeUndefined();
    expect(runtimeChatFallback({ ...usable, researchMode: 'NONE' })).toBeUndefined();
    expect(runtimeChatFallback({ ...usable, researchMode: 'AUTO' })).toBeUndefined();
  });

  it('keeps an old server on the older path', () => {
    expect(
      runtimeChatFallback({ ...usable, protocol: runtimeProtocolFallback('unsupported-version') }),
    ).toBe('old-server');
  });

  it.each(['SEARCH', 'SEARCH_FETCH', 'SEARCH_EXTRACT'] as const)(
    'never drops research mode %s',
    (researchMode) => {
      expect(runtimeChatFallback({ ...usable, researchMode })).toBe('research-mode');
    },
  );

  it.each(['file', 'selection', 'workspace'] as const)(
    'never drops the chosen context %s',
    (contextMode) => {
      expect(runtimeChatFallback({ ...usable, contextMode })).toBe('context-mode');
    },
  );

  it('resolves smart context, and treats an unknown answer as context', () => {
    const smart = { ...usable, contextMode: 'smart' as const };
    expect(runtimeChatFallback(smart)).toBeUndefined();
    expect(runtimeChatFallback({ ...smart, readiness: undefined })).toBe('context-mode');
    expect(
      runtimeChatFallback({
        ...smart,
        readiness: { hasActiveFile: true, hasSelection: false, hasWorkspace: true, trusted: true },
      }),
    ).toBe('context-mode');
  });

  it('keeps a question on the older path where the server cannot give it what chat gives', () => {
    const protocol = { ...usable.protocol, descriptor: {} } as RuntimeChatRouteInput['protocol'];
    expect(runtimeChatFallback({ ...usable, protocol })).toBe('chat-features');
    expect(runtimeChatFallback({ ...usable, protocol, writes: true })).toBeUndefined();
  });

  it('keeps a router mode the run start has no field for', () => {
    expect(runtimeChatFallback({ ...usable, routingMode: 'COST_SAVER' })).toBe('router-mode');
  });

  it('needs a read tool, because a run start must name at least one', () => {
    expect(runtimeChatFallback({ ...usable, manifest: undefined })).toBe('no-read-tools');
    expect(
      runtimeChatFallback({
        ...usable,
        manifest: { targets: [{ capabilities: ['workspace.command'] }] } as never,
      }),
    ).toBe('no-read-tools');
  });
});

describe('whether the prompt fits the run start', () => {
  const room = RUNTIME_START_PROMPT_BYTES - RUNTIME_START_PROMPT_RESERVE_BYTES;

  it('accepts the last byte that fits and refuses the next one', () => {
    expect(runtimePromptFallback('a'.repeat(room))).toBeUndefined();
    expect(runtimePromptFallback('a'.repeat(room + 1))).toBe('prompt-too-long');
  });

  it('counts bytes, not characters', () => {
    expect(runtimePromptFallback('ع'.repeat(room / 2 + 1))).toBe('prompt-too-long');
  });

  it('refuses a blank prompt, which the server rejects', () => {
    expect(runtimePromptFallback(' \n ')).toBe('prompt-empty');
  });
});
