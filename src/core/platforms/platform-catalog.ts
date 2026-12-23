import { CLOUD_PLATFORMS } from './catalog/cloud-platforms';
import { DATA_PLATFORMS } from './catalog/data-platforms';
import { DESIGN_PLATFORMS } from './catalog/design-platforms';
import { DOCUMENT_PLATFORMS } from './catalog/documents-platforms';
import { QUALITY_PLATFORMS } from './catalog/quality-platforms';
import { WORK_PLATFORMS } from './catalog/work-platforms';

import type { PlatformEntry } from './platform-catalog.types';

/** Every platform the user can connect from the picker. */
export const PLATFORM_CATALOG: readonly PlatformEntry[] = [
  ...WORK_PLATFORMS,
  ...DOCUMENT_PLATFORMS,
  ...DESIGN_PLATFORMS,
  ...CLOUD_PLATFORMS,
  ...DATA_PLATFORMS,
  ...QUALITY_PLATFORMS,
];

export function findPlatform(id: string): PlatformEntry | undefined {
  return PLATFORM_CATALOG.find((entry) => entry.id === id);
}
