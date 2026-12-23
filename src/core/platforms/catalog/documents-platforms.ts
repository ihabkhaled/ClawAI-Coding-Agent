import { COMMUNICATION_PLATFORMS } from './documents-platforms-communication';
import { KNOWLEDGE_PLATFORMS } from './documents-platforms-knowledge';
import { OFFICE_PLATFORMS } from './documents-platforms-office';

import type { PlatformEntry } from '../platform-catalog.types';

/** Documents, storage, mail, calendar and communication. */
export const DOCUMENT_PLATFORMS: readonly PlatformEntry[] = [
  ...OFFICE_PLATFORMS,
  ...KNOWLEDGE_PLATFORMS,
  ...COMMUNICATION_PLATFORMS,
];
