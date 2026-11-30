import { z } from 'zod';

import { isPublicUrlHost } from './network-address';

/** Schemes a fetch may use. Everything else is a way to reach something that is not the web. */
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export const webSearchSchema = z
  .object({
    query: z.string().trim().min(1).max(2_000),
    maxResults: z.number().int().min(1).max(25).optional(),
    providerId: z.string().min(1).max(200).optional(),
  })
  .strict();

export const webFetchSchema = z
  .object({
    url: z.string().min(1).max(4_096),
    timeoutMs: z.number().int().min(1_000).max(60_000).optional(),
    refresh: z.boolean().optional(),
  })
  .strict();

/**
 * The URL a fetch may be given, or a refusal saying why not.
 *
 * The fetch itself happens on the server, which is exactly why this check
 * exists: a tool the model can call with any string, backed by a server that
 * will dutifully retrieve it, is a request-forgery primitive unless something
 * decides what counts as the web. A workspace file or a web page can put a URL
 * in front of the model, so the model's choice of URL is untrusted input.
 *
 * Only the host as written is judged. A name that resolves to a private address
 * still gets through, and it has to: resolution happens on the server that
 * performs the fetch, and resolving it here would answer a different question at
 * a different time. This is the cheap half of the defence.
 *
 * Credentials embedded in a URL are refused rather than stripped. Stripping
 * would silently send an unauthenticated request the caller did not intend,
 * and a caller who put a password in a URL needs to be told, not helped.
 */
export function assertFetchableUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Not a URL: ${raw}`);
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new Error(`Only http and https may be fetched, not ${url.protocol}`);
  }
  if (url.username.length > 0 || url.password.length > 0) {
    throw new Error('A URL carrying credentials will not be fetched');
  }
  if (!isPublicUrlHost(url.hostname)) {
    throw new Error(`Refusing to fetch a private address: ${url.hostname}`);
  }
  return url;
}

export const webCrawlSchema = z
  .object({
    url: z.string().min(1).max(4_096),
    maxPages: z.number().int().min(1).max(30).optional(),
    maxDepth: z.number().int().min(1).max(3).optional(),
    timeoutMs: z.number().int().min(1_000).max(60_000).optional(),
    refresh: z.boolean().optional(),
  })
  .strict();
