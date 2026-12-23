import { CODE_WORK_PLATFORMS } from './work-platforms-code';
import { PROJECT_WORK_PLATFORMS } from './work-platforms-projects';

import type { PlatformEntry } from '../platform-catalog.types';

export const WORK_PLATFORMS: readonly PlatformEntry[] = [
  ...CODE_WORK_PLATFORMS,
  ...PROJECT_WORK_PLATFORMS,
];
