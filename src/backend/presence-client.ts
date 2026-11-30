import { z } from 'zod';

import {
  PRESENCE_HEARTBEAT_PATH,
  PRESENCE_REQUEST_TIMEOUT_MS,
} from '../core/presence-heartbeat.constants';

import type { ResearchRequester } from './research-client';

/**
 * Marks the signed-in person online (`204`). The request has no body, so nothing
 * about the workspace, its files or any prompt can travel with it. It goes
 * through the authenticated POST seam, is never retried and gives up quickly.
 */
export async function sendPresence(post: ResearchRequester, signal: AbortSignal): Promise<void> {
  await post(PRESENCE_HEARTBEAT_PATH, z.unknown(), {
    method: 'POST',
    body: undefined,
    signal: AbortSignal.any([signal, AbortSignal.timeout(PRESENCE_REQUEST_TIMEOUT_MS)]),
  });
}
