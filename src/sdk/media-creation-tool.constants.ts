import type { AgentToolCategory } from './workspace-toolkit.types';

/** One request to the server; the file download is bounded by the whole creation instead. */
export const MEDIA_HTTP_TIMEOUT_MS = 30_000;

/** Every operation of `workspace.create-media` and the grant it needs. */
export const MEDIA_TOOL_OPERATIONS: Readonly<Record<string, AgentToolCategory>> = {
  models: 'http',
  image: 'http-write',
  audio: 'http-write',
  video: 'http-write',
};

/** Shown first in the approval question, whatever the call says. */
export const MEDIA_APPROVAL_NOTE = 'uses your ClawAI plan';
