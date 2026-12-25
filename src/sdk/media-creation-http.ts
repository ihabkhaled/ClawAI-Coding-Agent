import { mediaCreationClient } from '../backend/media-creation-client';
import { downloadMediaFile } from '../backend/media-creation-download';
import { MediaCreationError } from '../backend/media-creation-error';
import { clawFetch } from '../core/client-version';
import { mediaModelsFrom } from '../core/media-creation';
import { limitKind } from '../core/retry-classifier';
import { threadOriginForSource } from '../core/thread-source';
import { RuntimeHttpError } from '../headless/runtime-http-error';
import { RuntimeLimitReachedError } from '../headless/runtime-limit-reached-error';

import { MEDIA_HTTP_TIMEOUT_MS } from './media-creation-tool.constants';

import type {
  MediaChatMessage,
  MediaCreationPort,
  MediaCreationTiming,
} from '../backend/media-creation-client.types';
import type { MediaCatalogRow } from '../core/media-creation.types';

type Json = Record<string, unknown>;

interface Call {
  readonly method?: 'GET' | 'POST' | 'PATCH';
  readonly body?: unknown;
  readonly signal?: AbortSignal | undefined;
}

function isJson(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A quota, plan or credit refusal says what ran out instead of the raw HTTP body. */
function refusalOf(error: RuntimeHttpError): Error {
  const kind = limitKind(error.status, error.code);
  return kind === undefined || error.code === undefined
    ? error
    : new RuntimeLimitReachedError(kind, error.code, error);
}

function catalogRows(body: unknown): readonly MediaCatalogRow[] {
  if (!Array.isArray(body)) return [];
  return body.flatMap((entry: unknown): MediaCatalogRow[] => {
    if (!isJson(entry)) return [];
    const { provider, modelKey, lifecycle } = entry;
    if (typeof provider !== 'string' || typeof modelKey !== 'string') return [];
    return [
      { provider, modelKey, lifecycle: typeof lifecycle === 'string' ? lifecycle : undefined },
    ];
  });
}

function messagesFrom(body: unknown): readonly MediaChatMessage[] {
  const rows: unknown = isJson(body) ? body.data : undefined;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown): MediaChatMessage[] =>
    isJson(row) && typeof row.role === 'string'
      ? [
          {
            role: row.role,
            content: typeof row.content === 'string' ? row.content : '',
            metadata: row.metadata,
          },
        ]
      : [],
  );
}

function idOf(body: unknown): string {
  const id = isJson(body) ? body.id : undefined;
  if (typeof id === 'string' && id.length > 0) return id;
  throw new Error('The conversation for this file could not be opened.');
}

/**
 * Media creation for the command line and the SDK, over the same routes the
 * editor uses. `token` is read per call, because a run signs in after its tools
 * are built.
 */
export function httpMediaCreation(
  baseUrl: string,
  token: () => string | undefined,
  base?: typeof fetch,
  timing: MediaCreationTiming = {},
): MediaCreationPort {
  const fetcher = clawFetch(base);
  const authorization = (): Readonly<Record<string, string>> => {
    const bearer = token();
    if (bearer === undefined) {
      throw new MediaCreationError('SIGNED_OUT', 'Sign in to ClawAI first.');
    }
    return { Authorization: `Bearer ${bearer}` };
  };
  const call = async (path: string, options: Call = {}): Promise<unknown> => {
    const limit = AbortSignal.timeout(MEDIA_HTTP_TIMEOUT_MS);
    const response = await fetcher(baseUrl + path, {
      method: options.method ?? 'GET',
      headers: {
        ...authorization(),
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      signal: options.signal === undefined ? limit : AbortSignal.any([limit, options.signal]),
    });
    const text = await response.text();
    if (!response.ok) throw refusalOf(RuntimeHttpError.fromResponse(path, response, text));
    return text.length === 0 ? {} : (JSON.parse(text) as unknown);
  };
  return mediaCreationClient(
    {
      catalog: async (signal) =>
        mediaModelsFrom(catalogRows(await call('/connectors/available-models', { signal }))),
      openThread: async (title, signal) => {
        const body = { title, routingMode: 'AUTO', origin: threadOriginForSource('cli') };
        const id = idOf(await call('/chat-threads', { method: 'POST', body, signal }));
        await call(`/chat-threads/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { isArchived: true },
          signal,
        });
        return id;
      },
      send: async ({ threadId, content, target }, signal) => {
        const choice =
          target === undefined
            ? { routingMode: 'AUTO' }
            : {
                routingMode: 'MANUAL_MODEL',
                provider: target.provider,
                model: target.model,
              };
        const body = { threadId, content, ...choice };
        await call('/chat-messages', { method: 'POST', body, signal });
      },
      messages: async (threadId) =>
        messagesFrom(await call(`/chat-messages/thread/${encodeURIComponent(threadId)}?limit=10`)),
      stopThread: async (threadId) => {
        await call(`/chat-messages/stream/${encodeURIComponent(threadId)}/cancel`, {
          method: 'POST',
        });
      },
      row: (path) => call(path),
      cancel: async (path) => {
        await call(path, { method: 'POST' });
      },
      download: (fileId, maxBytes, signal) =>
        downloadMediaFile(
          `${baseUrl}/files/download/${encodeURIComponent(fileId)}`,
          authorization(),
          maxBytes,
          signal,
          fetcher,
        ),
    },
    timing,
  );
}
