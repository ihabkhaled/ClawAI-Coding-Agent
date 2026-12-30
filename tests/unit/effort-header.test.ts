import { afterEach, describe, expect, it, vi } from 'vitest';

import { effortFetch, effortHeaders } from '../../src/core/effort-header';

describe('effort header', () => {
  it('sends nothing until a level is picked, and nothing outside chat', () => {
    expect(effortHeaders('/chat-messages', undefined)).toEqual({});
    expect(effortHeaders('/auth/refresh', 'MAX')).toEqual({});
  });

  it('sends a picked Instant or Low too', () => {
    expect(effortHeaders('/chat-messages', 'MINIMAL')).toEqual({ 'X-Claw-Effort': 'MINIMAL' });
    expect(effortHeaders('/chat-messages', 'LOW')).toEqual({ 'X-Claw-Effort': 'LOW' });
  });

  it('names a picked level on every chat route', () => {
    expect(effortHeaders('/chat-messages/runtime/runs', 'HIGH')).toEqual({
      'X-Claw-Effort': 'HIGH',
    });
  });
});

describe('effort fetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the pick on every request and keeps the other headers', async () => {
    const sent = vi.fn<typeof fetch>(async () => await Promise.resolve(new Response()));
    vi.stubGlobal('fetch', sent);
    const picked: { level?: 'HIGH' } = {};
    const send = effortFetch(() => picked.level);
    await send('https://claw.example/api/v1/chat-messages', { headers: { Accept: 'x' } });
    picked.level = 'HIGH';
    await send('https://claw.example/api/v1/chat-messages', { headers: { Accept: 'x' } });

    expect(sent.mock.calls.map(([, init]) => init?.headers)).toEqual([
      { Accept: 'x' },
      { Accept: 'x', 'X-Claw-Effort': 'HIGH' },
    ]);
  });
});
