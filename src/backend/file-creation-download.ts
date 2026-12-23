import { FileCreationError } from '../core/file-creation';

import { BackendRequestError } from './backend-errors';
import { fetchLease } from './backend-fetch';
import { throwBackendResponseError } from './backend-response';
import { FILE_CREATION_DOWNLOAD_TIMEOUT_MS } from './file-creation-client.constants';
import { discardResponseBody, type ResponseLease } from './response-lease';
import { retentionRequestHeaders } from './zero-retention-guard';

import type { DownloadedBytes } from './file-creation-client.types';

interface DownloadInput {
  readonly fetcher: typeof fetch;
  readonly url: string;
  /** The same path without the host, for the retention check. */
  readonly path: string;
  readonly token: string | undefined;
  readonly limitBytes: number;
  readonly signal?: AbortSignal | undefined;
}

/** Reads at most `limitBytes`; one byte more and nothing is kept. The fetch signal ends a stalled read. */
async function readBounded(lease: ResponseLease, limitBytes: number): Promise<Uint8Array> {
  const reader = lease.response.body?.getReader();
  if (reader === undefined) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    total += part.value.byteLength;
    if (total > limitBytes) {
      await reader.cancel();
      throw new FileCreationError('file-too-large');
    }
    chunks.push(part.value);
  }
  return new Uint8Array(Buffer.concat(chunks, total));
}

/**
 * One finished file, with the user's token, from the ClawAI address only.
 *
 * A redirect is an error: following one would fetch bytes from an address
 * nobody chose, and the file is meant to come from the server that made it.
 */
export async function downloadCreatedFile(input: DownloadInput): Promise<DownloadedBytes> {
  if (input.token === undefined) {
    throw new BackendRequestError('Connect to ClawAI to continue.', 401, false);
  }
  const lease = await fetchLease(
    (url: string | URL | Request, init?: RequestInit) =>
      input.fetcher(url, { ...init, redirect: 'error' }),
    input.url,
    {
      method: 'GET',
      headers: {
        Accept: '*/*',
        ...retentionRequestHeaders('GET', input.path),
        Authorization: `Bearer ${input.token}`,
      },
      timeoutMs: FILE_CREATION_DOWNLOAD_TIMEOUT_MS,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    },
  );
  if (!lease.response.ok) return throwBackendResponseError(lease);
  if (Number(lease.response.headers.get('content-length') ?? '0') > input.limitBytes) {
    await discardResponseBody(lease);
    throw new FileCreationError('file-too-large');
  }
  try {
    const bytes = await readBounded(lease, input.limitBytes);
    return { bytes, contentType: lease.response.headers.get('content-type') };
  } finally {
    lease.release();
  }
}
