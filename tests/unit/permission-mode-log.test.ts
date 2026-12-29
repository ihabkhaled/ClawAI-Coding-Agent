import { describe, expect, it, vi } from 'vitest';

import { logPermissionModeChanges } from '../../src/infrastructure/runtime-run-state-log';

describe('the approval mode log', () => {
  it('records a change and stays quiet otherwise', () => {
    let tell: (snapshot: { permissionMode: string }) => void = () => undefined;
    const warn = vi.fn();

    logPermissionModeChanges(
      {
        subscribe: (listener: never) => {
          tell = listener;
          tell({ permissionMode: 'ASK' });
          return () => undefined;
        },
      },
      { warn },
    );
    tell({ permissionMode: 'ASK' });
    tell({ permissionMode: 'BYPASS_PERMISSIONS' });

    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Approval mode changed: ASK to BYPASS_PERMISSIONS',
    );
  });
});
