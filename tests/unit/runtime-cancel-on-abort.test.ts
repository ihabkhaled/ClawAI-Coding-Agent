import { describe, expect, it, vi } from 'vitest';

import { cancelOnAbort } from '../../src/services/runtime-cancel-on-abort';

describe('cancelOnAbort', () => {
  it('cancels the run as soon as the request is stopped', () => {
    const controller = new AbortController();
    const cancel = vi.fn().mockRejectedValue(new Error('already gone'));
    cancelOnAbort(controller.signal, { cancel });

    controller.abort();

    expect(cancel).toHaveBeenCalledOnce();
  });

  it('does nothing once detached', () => {
    const controller = new AbortController();
    const cancel = vi.fn();
    cancelOnAbort(controller.signal, { cancel })();

    controller.abort();

    expect(cancel).not.toHaveBeenCalled();
  });
});
