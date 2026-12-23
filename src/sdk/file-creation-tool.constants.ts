import type { AgentToolCategory } from './workspace-toolkit.types';

/**
 * Listing the formats reads nothing. Creating a file sends text to the ClawAI
 * server, which keeps it, so it is a network write (`http-write`): asked about
 * in every mode and denied with nobody to ask. It needs the `write` grant too.
 */
export const FILE_CREATION_TOOL_OPERATIONS: Readonly<Record<string, AgentToolCategory>> = {
  formats: 'read',
  create: 'http-write',
};

/** One request that starts or reads a job may run this long. */
export const FILE_CREATION_REQUEST_TIMEOUT_MS = 60_000;
