import { fileCreationPort } from '../backend/file-creation-client';
import { downloadCreatedFile } from '../backend/file-creation-download';
import { retentionRequestHeaders } from '../backend/zero-retention-guard';
import { clawFetch } from '../core/client-version';
import { RuntimeHttpError } from '../headless/runtime-http-error';

import { FILE_CREATION_REQUEST_TIMEOUT_MS } from './file-creation-tool.constants';

import type { FileCreationPort } from '../backend/file-creation-client.types';
import type { z } from 'zod';

interface JsonRequest {
  readonly method: 'GET' | 'POST';
  readonly body?: unknown;
  readonly signal?: AbortSignal | undefined;
}

/**
 * File creation with the run's own token. `token` is read per call because the
 * run signs in after the toolkit is built. The start is sent once, never retried.
 */
export function httpFileCreation(
  baseUrl: string,
  token: () => string | undefined,
  base?: typeof fetch,
): FileCreationPort {
  const fetcher = clawFetch(base);
  const request = async <T>(
    path: string,
    schema: z.ZodType<T>,
    { method, body, signal }: JsonRequest,
  ): Promise<T> => {
    const bearer = token();
    const timeout = AbortSignal.timeout(FILE_CREATION_REQUEST_TIMEOUT_MS);
    const response = await fetcher(baseUrl + path, {
      method,
      headers: {
        ...retentionRequestHeaders(method, path),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` }),
      },
      signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (!response.ok) throw RuntimeHttpError.fromResponse(path, response, text);
    return schema.parse(JSON.parse(text));
  };
  return fileCreationPort({
    post: (path, schema, options) => request(path, schema, options),
    get: (path, schema, signal) => request(path, schema, { method: 'GET', signal }),
    download: (path, limitBytes, signal) =>
      downloadCreatedFile({
        fetcher,
        url: baseUrl + path,
        path,
        token: token(),
        limitBytes,
        signal,
      }),
  });
}
