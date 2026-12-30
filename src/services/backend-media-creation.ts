import { z } from 'zod';

import { mediaCreationClient } from '../backend/media-creation-client';
import { downloadMediaFile } from '../backend/media-creation-download';
import { MediaCreationError } from '../backend/media-creation-error';
import { retentionRequestHeaders } from '../backend/zero-retention-guard';
import { mediaModelsFrom } from '../core/media-creation';

import type { BackendClient } from '../backend/backend-client';
import type {
  MediaCreationPort,
  MediaCreationTiming,
  MediaCreationTransport,
} from '../backend/media-creation-client.types';

const MESSAGES_READ = 10;

/** The signed-in calls, on one client: signing in again half way must not split a creation. */
export function mediaTransportFor(client: BackendClient): MediaCreationTransport {
  return {
    catalog: async () => mediaModelsFrom(await client.getConnectorModels()),
    openThread: async (title, signal) => {
      const thread = await client.createThread({ title, routingMode: 'AUTO' });
      signal.throwIfAborted();
      await client.updateThread(thread.id, { isArchived: true });
      return thread.id;
    },
    send: async ({ threadId, content, target }, signal) => {
      await client.sendMessage(
        {
          threadId,
          content,
          ...(target === undefined
            ? { routingMode: 'AUTO' }
            : {
                routingMode: 'MANUAL_MODEL',
                provider: target.provider,
                model: target.model,
                modelDisplayName: target.name,
              }),
        },
        signal,
      );
    },
    messages: (threadId) => client.listMessages(threadId, MESSAGES_READ),
    stopThread: (threadId) => client.cancelStream(threadId),
    row: (path) => client.remoteRequest(path, z.unknown()),
    cancel: async (path) => {
      await client.remoteRequest(path, z.unknown(), { method: 'POST' });
    },
    download: async (fileId, maxBytes, signal) => {
      const token = await client.currentAccessToken();
      if (token === undefined) {
        throw new MediaCreationError('SIGNED_OUT', 'Sign in to ClawAI first.');
      }
      const path = `/files/download/${encodeURIComponent(fileId)}`;
      return downloadMediaFile(
        client.authorizationUrl(`/api/v1${path}`),
        { ...retentionRequestHeaders('GET', path), Authorization: `Bearer ${token}` },
        maxBytes,
        signal,
      );
    },
  };
}

/** Media creation bound to whichever backend client is current when a call starts. */
export function backendMediaCreation(
  backend: () => BackendClient,
  timing: MediaCreationTiming = {},
): MediaCreationPort {
  const port = (): MediaCreationPort => mediaCreationClient(mediaTransportFor(backend()), timing);
  return {
    models: (signal) => port().models(signal),
    create: (request, options) => port().create(request, options),
  };
}
