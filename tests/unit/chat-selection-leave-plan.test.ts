import { describe, expect, it, vi } from 'vitest';

import { handleSelectionControl } from '../../src/webview/chat-selection-control';

import type { ChatViewActions } from '../../src/webview/chat-view-actions';

function host(accepted: boolean) {
  const selectAgentMode = vi.fn(() => Promise.resolve());
  const actions = {
    selectAgentMode,
    selectPermissionMode: vi.fn(() => Promise.resolve(accepted)),
  } as unknown as ChatViewActions;
  return { actions, selectAgentMode };
}

const post = () => Promise.resolve();

describe('leaving Plan from the one mode selector', () => {
  it('leaves Plan once the chosen mode took effect', async () => {
    const { actions, selectAgentMode } = host(true);
    await handleSelectionControl(
      actions,
      { type: 'selectPermissionMode', mode: 'ASK', leavePlan: true },
      post,
    );
    expect(selectAgentMode).toHaveBeenCalledWith('AUTO');
  });

  it('stays read-only when the warning is refused or the workspace limits the mode', async () => {
    const { actions, selectAgentMode } = host(false);
    await handleSelectionControl(
      actions,
      { type: 'selectPermissionMode', mode: 'AUTONOMOUS_SCOPED', leavePlan: true },
      post,
    );
    expect(selectAgentMode).not.toHaveBeenCalled();
  });

  it('does not touch the agent mode outside Plan', async () => {
    const { actions, selectAgentMode } = host(true);
    await handleSelectionControl(actions, { type: 'selectPermissionMode', mode: 'ASK' }, post);
    expect(selectAgentMode).not.toHaveBeenCalled();
  });
});
