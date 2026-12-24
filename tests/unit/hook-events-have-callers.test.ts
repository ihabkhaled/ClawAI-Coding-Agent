import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HOOK_EVENTS } from '../../src/core/lifecycle-hook';

import type { HookEvent } from '../../src/core/lifecycle-hook.types';

/**
 * The source file that fires each event. A declared event nothing fires is a
 * setting that looks like it works and never does; `run-start` and `run-end`
 * were exactly that. A new event cannot be added without naming its caller here:
 * the record is keyed by every declared event.
 */
const CALLERS: Record<HookEvent, string> = {
  'run-start': 'src/services/run-lifecycle-watch.ts',
  'run-end': 'src/services/run-lifecycle-watch.ts',
  'before-tool': 'src/services/runtime-tool-dispatcher.ts',
  'after-tool': 'src/services/runtime-after-tool.ts',
  'approval-requested': 'src/services/runtime-studio-helpers.ts',
  interrupt: 'src/services/run-lifecycle-watch.ts',
  'before-compaction': 'src/services/conversation-compaction.ts',
  'sub-agent-start': 'src/services/hooked-sub-agent-executor.ts',
  'sub-agent-end': 'src/services/hooked-sub-agent-executor.ts',
  'model-switch': 'src/core/model-switch.ts',
};

describe('every declared hook event has a caller', () => {
  it('names a caller for each declared event and no other', () => {
    expect(Object.keys(CALLERS).sort()).toEqual([...HOOK_EVENTS].sort());
  });

  it.each(HOOK_EVENTS)('%s is fired by its caller', (name) => {
    const source = readFileSync(join(process.cwd(), CALLERS[name]), 'utf8');

    expect(source).toContain(`'${name}'`);
  });
});
