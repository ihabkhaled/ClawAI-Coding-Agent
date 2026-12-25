import { describe, expect, it, vi } from 'vitest';

import { fetchOrganizationPolicy } from '../../src/backend/organization-policy-client';

describe('the organization policy request', () => {
  // The server sends `desktopUse` only to a client that asks, so an older strict client
  // never gets a key it would refuse the whole policy over.
  it('says it understands the screen control field', async () => {
    const request = vi.fn().mockResolvedValue(undefined);

    await fetchOrganizationPolicy(request);

    expect(request.mock.calls[0]?.[0]).toBe(
      '/agent/organizations/policy/effective?capabilities=desktop-screen',
    );
  });
});
