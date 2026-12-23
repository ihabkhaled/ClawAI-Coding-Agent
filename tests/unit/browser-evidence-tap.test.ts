import { describe, expect, it, vi } from 'vitest';

import { BrowserEvidenceTap } from '../../src/services/browser-evidence-tap';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { BrowserCallObserver } from '../../src/services/browser-evidence-tap.types';

function invocation(toolName = 'workspace.browser'): ToolInvocation {
  return {
    toolName,
    operation: 'navigate',
    runId: 'run-0001',
    arguments: { sessionId: 'browser-1' },
  } as unknown as ToolInvocation;
}

function observer(): BrowserCallObserver {
  return { started: vi.fn(), completed: vi.fn(), failed: vi.fn() };
}

const CALL = { runId: 'run-0001', operation: 'navigate', browserSessionId: 'browser-1' };

describe('BrowserEvidenceTap', () => {
  it('tells an observer about a browser call and returns the same output', async () => {
    const tap = new BrowserEvidenceTap();
    const watching = observer();
    tap.observe(watching);
    const output = { structured: { evidence: {} } };

    expect(await tap.around(invocation(), () => Promise.resolve(output))).toBe(output);

    expect(watching.started).toHaveBeenCalledWith(CALL);
    expect(watching.completed).toHaveBeenCalledWith(CALL, output.structured);
    expect(watching.failed).not.toHaveBeenCalled();
  });

  it('reports a failure and still throws it', async () => {
    const tap = new BrowserEvidenceTap();
    const watching = observer();
    tap.observe(watching);
    const error = new Error('no such page');

    await expect(tap.around(invocation(), () => Promise.reject(error))).rejects.toBe(error);

    expect(watching.failed).toHaveBeenCalledWith(CALL, error);
  });

  it('ignores other tools, and an observer that has left', async () => {
    const tap = new BrowserEvidenceTap();
    const watching = observer();
    const subscription = tap.observe(watching);

    await tap.around(invocation('workspace.files'), () => Promise.resolve({}));
    subscription.dispose();
    await tap.around(invocation(), () => Promise.resolve({}));

    expect(watching.started).not.toHaveBeenCalled();
  });

  it('never lets a broken observer change the call', async () => {
    const tap = new BrowserEvidenceTap();
    const broken = (): never => {
      throw new Error('observer');
    };
    tap.observe({ started: broken, completed: broken, failed: broken });

    expect(await tap.around(invocation(), () => Promise.resolve({ modelText: 'ok' }))).toEqual({
      modelText: 'ok',
    });
  });
});
