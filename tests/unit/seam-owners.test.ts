import { describe, expect, it, vi } from 'vitest';

import { useProjectMemorySource } from '../../src/services/project-memory-context';
import { useScopedRulesSource } from '../../src/services/scoped-rules-context';
import { ChatExtraRouter, ExtraStateDiff } from '../../src/webview/chat-extras';

import type { ProjectMemorySource } from '../../src/services/project-memory-context.types';
import type { ScopedRulesSource } from '../../src/services/scoped-rules-context.types';

const message = (
  extra: string,
  payload: unknown,
): { type: 'extra'; extra: string; payload: unknown } => ({
  type: 'extra',
  extra,
  payload,
});

describe('ChatExtraRouter', () => {
  it('refuses a second feature for the same extra instead of replacing the first', () => {
    const router = new ChatExtraRouter();
    router.on('goal', vi.fn());
    expect(() => router.on('goal', vi.fn())).toThrow(/Two features answer the panel extra "goal"/u);
  });

  it('lets an extra be registered again once its feature let go', () => {
    const router = new ChatExtraRouter();
    router.on('goal', vi.fn()).dispose();
    expect(() => router.on('goal', vi.fn())).not.toThrow();
  });

  it('does not let an old feature remove the one that came after it', async () => {
    const router = new ChatExtraRouter();
    const first = router.on('goal', vi.fn());
    first.dispose();
    const second = vi.fn();
    router.on('goal', second);
    first.dispose();
    await router.handle(message('goal', { a: 1 }), 's-1', vi.fn());
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('says once when the panel sends to an extra nothing answers, and still consumes the message', async () => {
    const router = new ChatExtraRouter();
    const heard = vi.fn();
    router.onUnhandled(heard);
    expect(await router.handle(message('slash', {}), 's-1', vi.fn())).toBe(true);
    expect(await router.handle(message('slash', {}), 's-1', vi.fn())).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith('slash');
  });

  it('leaves a message that is not an extra to the caller', async () => {
    expect(await new ChatExtraRouter().handle({ type: 'ready' }, 's-1', vi.fn())).toBe(false);
  });
});

describe('ExtraStateDiff', () => {
  it('passes a payload once and holds it back while it does not change', () => {
    const diff = new ExtraStateDiff();
    expect(diff.changed([message('meter', { used: 1 })])).toHaveLength(1);
    expect(diff.changed([message('meter', { used: 1 })])).toHaveLength(0);
    expect(diff.changed([message('meter', { used: 2 })])).toHaveLength(1);
  });

  it('tracks each extra on its own', () => {
    const diff = new ExtraStateDiff();
    diff.changed([message('a', 1), message('b', 1)]);
    const next = diff.changed([message('a', 1), message('b', 2)]);
    expect(next).toEqual([message('b', 2)]);
  });
});

describe('single-owner sources', () => {
  it('refuses a second project-memory source while the first is in place', () => {
    const first = {} as ProjectMemorySource;
    const lease = useProjectMemorySource(first);
    try {
      expect(() => useProjectMemorySource({} as ProjectMemorySource)).toThrow(/project-memory/u);
      expect(() => useProjectMemorySource(first)).not.toThrow();
    } finally {
      lease.dispose();
    }
    const again = useProjectMemorySource({} as ProjectMemorySource);
    again.dispose();
  });

  it('refuses a second scoped-rules source while the first is in place', () => {
    const first = {} as ScopedRulesSource;
    const lease = useScopedRulesSource(first);
    try {
      expect(() => useScopedRulesSource({} as ScopedRulesSource)).toThrow(/scoped-rules/u);
    } finally {
      lease.dispose();
    }
    const again = useScopedRulesSource({} as ScopedRulesSource);
    again.dispose();
  });
});
