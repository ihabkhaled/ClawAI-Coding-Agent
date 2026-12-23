import { DATABASE_PLATFORMS } from './cloud-platforms-databases';
import { HOSTING_PLATFORMS } from './cloud-platforms-hosting';
import { MANAGED_DATABASE_PLATFORMS } from './cloud-platforms-managed-data';

import type { PlatformEntry } from '../platform-catalog.types';

/** Cloud, hosting, infrastructure and databases. */
export const CLOUD_PLATFORMS: readonly PlatformEntry[] = [
  ...HOSTING_PLATFORMS,
  ...MANAGED_DATABASE_PLATFORMS,
  ...DATABASE_PLATFORMS,
];
