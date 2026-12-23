import { describe, expect, it } from 'vitest';

import { HOOK_EVENTS, lifecycleHookSchema } from '../../src/core/lifecycle-hook';
import { BLOCKABLE_HOOK_EVENTS, decideFromHook } from '../../src/core/lifecycle-hook-block';
import { NEW_HOOK_EVENTS } from '../../src/core/lifecycle-hook-events.constants';
import { HOOK_INPUT_TEXT_LIMIT, lifecycleHookInput } from '../../src/core/lifecycle-hook-input';

describe('hook events', () => {
  it('accepts every new event in the hook setting, once', () => {
    for (const event of NEW_HOOK_EVENTS) {
      expect(lifecycleHookSchema.safeParse({ event, command: 'x' }).success).toBe(true);
    }
    expect(new Set(HOOK_EVENTS).size).toBe(HOOK_EVENTS.length);
  });

  it('can only block what has not happened yet', () => {
    expect(BLOCKABLE_HOOK_EVENTS).toEqual(['before-tool', 'approval-requested', 'sub-agent-start']);
  });

  it.each(HOOK_EVENTS.filter((event) => !BLOCKABLE_HOOK_EVENTS.includes(event)))(
    'never blocks on %s, however the hook ends',
    (event) => {
      const hook = { event, blocking: true };

      expect(decideFromHook(hook, 1, false).blocked).toBe(false);
      expect(decideFromHook(hook, undefined, true).blocked).toBe(false);
      expect(decideFromHook(hook, undefined, false).blocked).toBe(false);
    },
  );

  it.each(['approval-requested', 'sub-agent-start'] as const)(
    'lets a blocking %s hook refuse by failing, hanging or crashing',
    (event) => {
      const hook = { event, blocking: true };

      expect(decideFromHook(hook, 0, false)).toEqual({ blocked: false, reason: 'passed' });
      expect(decideFromHook(hook, 1, false)).toEqual({ blocked: true, reason: 'refused' });
      expect(decideFromHook(hook, undefined, true)).toEqual({ blocked: true, reason: 'timed-out' });
      expect(decideFromHook(hook, undefined, false)).toEqual({ blocked: true, reason: 'crashed' });
    },
  );
});

describe('lifecycleHookInput', () => {
  it('is one line of JSON with the event and its fields', () => {
    const input = lifecycleHookInput({ event: 'before-compaction', messageCount: 42 });

    expect(input.endsWith('\n')).toBe(true);
    expect(JSON.parse(input)).toEqual({
      schemaVersion: 1,
      event: 'before-compaction',
      messageCount: 42,
    });
  });

  it('stays one line when a value carries a line break', () => {
    const input = lifecycleHookInput({ event: 'sub-agent-start', subAgentId: 'a\n{"event":"x"}' });

    expect(input.trimEnd()).not.toContain('\n');
  });

  it('bounds a long value', () => {
    const input = lifecycleHookInput({
      event: 'model-switch',
      from: 'm'.repeat(10_000),
      to: 'AUTO',
      reason: 'user',
    });

    expect((JSON.parse(input) as { from: string }).from).toHaveLength(HOOK_INPUT_TEXT_LIMIT);
  });

  it('redacts a credential, even one that the length limit would cut', () => {
    const hidden = 'hunter-example-value';
    const near = `${'m '.repeat(240)}password=${hidden}`;
    const input = lifecycleHookInput({ event: 'before-tool', toolName: near });

    expect(input).not.toContain('hunter');
    expect(input).toContain('[REDACTED]');
  });
});
