import { clawFetch } from '../core/client-version';

import { MediaCreationError } from './media-creation-error';

function tooLarge(maxBytes: number): MediaCreationError {
  return new MediaCreationError(
    'BAD_FILE',
    `The file is larger than ${String(maxBytes)} bytes and was not saved.`,
  );
}

/**
 * Downloads one file from the user's own ClawAI server.
 *
 * Redirects are refused, because the request carries the user's sign-in. The
 * body is read piece by piece and dropped at the limit, whatever length the
 * server declared.
 */
export async function downloadMediaFile(
  url: string,
  headers: Readonly<Record<string, string>>,
  maxBytes: number,
  signal: AbortSignal,
  fetcher: typeof fetch = clawFetch(),
): Promise<Uint8Array> {
  const response = await fetcher(url, { headers, redirect: 'error', signal });
  if (!response.ok) {
    await response.body?.cancel();
    throw new MediaCreationError(
      'FAILED',
      `The file could not be downloaded (HTTP ${String(response.status)}).`,
    );
  }
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes) {
    await response.body?.cancel();
    throw tooLarge(maxBytes);
  }
  const reader = response.body?.getReader();
  if (reader === undefined) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw tooLarge(maxBytes);
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
