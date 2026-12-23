import { AI_PLATFORMS } from './data-platforms-ai';
import { DATA_ANALYTICS_PLATFORMS } from './data-platforms-analytics';
import { BUSINESS_PLATFORMS } from './data-platforms-business';
import { DEVELOPER_PLATFORMS } from './data-platforms-developer';

import type { PlatformEntry } from '../platform-catalog.types';

export const DATA_PLATFORMS: readonly PlatformEntry[] = [
  ...DATA_ANALYTICS_PLATFORMS,
  ...BUSINESS_PLATFORMS,
  ...AI_PLATFORMS,
  ...DEVELOPER_PLATFORMS,
];
