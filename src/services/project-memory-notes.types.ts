import type { MemoryRefusalReason } from '../sdk/project-memory.types';

export type NoteSaveFailure = MemoryRefusalReason | 'full' | 'missing' | 'not-written';

export type NoteSaveOutcome =
  { readonly saved: true } | { readonly saved: false; readonly reason: NoteSaveFailure };
