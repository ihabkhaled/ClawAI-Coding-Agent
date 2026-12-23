import { DIAGRAM_PLATFORMS } from './design-platforms-diagrams';
import { MEDIA_PLATFORMS } from './design-platforms-media';
import { DESIGN_TOOL_PLATFORMS } from './design-platforms-tools';

import type { PlatformEntry } from '../platform-catalog.types';

/** Design, diagrams, whiteboards, media and website builders. */
export const DESIGN_PLATFORMS: readonly PlatformEntry[] = [
  ...DESIGN_TOOL_PLATFORMS,
  ...DIAGRAM_PLATFORMS,
  ...MEDIA_PLATFORMS,
];
