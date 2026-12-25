import { fileCreationPort } from '../backend/file-creation-client';
import { downloadCreatedFile } from '../backend/file-creation-download';
import { waitForCaller } from '../backend/response-lease';
import { clawFetch } from '../core/client-version';
import { joinApiUrl } from '../core/configuration';

import type { BackendClient } from '../backend/backend-client';
import type {
  FileCreationPort,
  FileCreationTransport,
} from '../backend/file-creation-client.types';

/**
 * File creation bound to whichever backend client is current: the same address,
 * the same session and the same refresh as every other call of the editor.
 */
export function backendFileCreation(
  backend: () => BackendClient,
  fetcher: typeof fetch = clawFetch(),
): FileCreationPort {
  return fileCreationPort(backendFileTransport(backend, fetcher));
}

export function backendFileTransport(
  backend: () => BackendClient,
  fetcher: typeof fetch = clawFetch(),
): FileCreationTransport {
  return {
    post: (path, schema, options) => backend().researchPost(path, schema, options),
    get: (path, schema, signal) => waitForCaller(backend().usageRequest(path, schema), signal),
    download: async (path, limitBytes, signal) => {
      const client = backend();
      return downloadCreatedFile({
        fetcher,
        url: joinApiUrl(client.authorizationUrl(''), path),
        path,
        token: await client.currentAccessToken(),
        limitBytes,
        signal,
      });
    },
  };
}
