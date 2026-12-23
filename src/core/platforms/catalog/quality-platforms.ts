import { OBSERVABILITY_PLATFORMS } from './quality-platforms-observability';
import { SECURITY_PLATFORMS } from './quality-platforms-security';
import { TESTING_PLATFORMS } from './quality-platforms-testing';

import type { PlatformEntry } from '../platform-catalog.types';

/** Observability, incident response, security, sign-in and testing platforms. */
export const QUALITY_PLATFORMS: readonly PlatformEntry[] = [
  ...OBSERVABILITY_PLATFORMS,
  ...SECURITY_PLATFORMS,
  ...TESTING_PLATFORMS,
];
