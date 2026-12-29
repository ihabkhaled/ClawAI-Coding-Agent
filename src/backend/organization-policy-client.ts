import { organizationPolicySchema, type OrganizationPolicy } from './contracts';

import type { z } from 'zod';

type Requester = <T>(path: string, schema: z.ZodType<T>) => Promise<T>;

/**
 * The policy every organization the user belongs to imposes, intersected by
 * the backend.
 *
 * Returns undefined when the backend has no such endpoint, so a client pointed
 * at an older deployment keeps working rather than refusing every tool call.
 * Failing open is right here and only here: this endpoint exists to TIGHTEN, so
 * its absence can only mean that nothing extra is imposed. An endpoint that
 * granted anything would have to fail closed. Bypass permissions is the one
 * thing that waits for a policy: without one it stays off (`modeUnderPolicy`).
 */
export async function fetchOrganizationPolicy(
  request: Requester,
): Promise<OrganizationPolicy | undefined> {
  try {
    // Without the query the server never sends `desktopUse`, and screen control stays off.
    return await request(
      '/agent/organizations/policy/effective?capabilities=desktop-screen',
      organizationPolicySchema,
    );
  } catch {
    return undefined;
  }
}
