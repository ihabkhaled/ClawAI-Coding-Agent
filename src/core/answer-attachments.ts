import { z } from 'zod';

import {
  ANSWER_ATTACHMENTS_MAX_FILES,
  ANSWER_ATTACHMENTS_MAX_SOURCES,
  ANSWER_ATTACHMENTS_TITLE_MAX_CHARS,
} from './answer-attachments.constants';
import { safeAnswerLink } from './answer-link';

import type {
  AnswerAttachments,
  AnswerFile,
  AnswerFileKind,
  AnswerSource,
} from './answer-attachments.types';

// An id becomes part of a path, so it may not hold anything that changes one.
export const answerFileIdSchema = z.string().regex(/^[\w-]{1,100}$/u);
const mediaKindSchema = z.enum(['audio', 'image', 'video']);

const citationSchema = z.object({
  index: z.number().int().positive(),
  title: z.string().nullish().catch(undefined),
  url: z.string(),
});
const mediaSchema = z.object({ kind: mediaKindSchema, id: answerFileIdSchema });

const storedSchema = z.object({
  type: z.string().catch(''),
  generationId: z.unknown().optional(),
  citations: z.unknown().optional(),
  mediaGenerations: z.unknown().optional(),
});

/** Stored JSON is read entry by entry: one odd entry never hides the others. */
function entries<T>(value: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const parsed = schema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

/** The web pages an answer cites: `http` and `https` only, each number once. */
function sourcesOf(citations: unknown): AnswerSource[] {
  const found = new Map<number, AnswerSource>();
  for (const citation of entries(citations, citationSchema)) {
    const url = safeAnswerLink(citation.url);
    if (url === undefined || found.has(citation.index)) continue;
    const { host } = new URL(url);
    const title = (citation.title ?? '').trim() || host;
    found.set(citation.index, {
      host,
      index: citation.index,
      title: title.slice(0, ANSWER_ATTACHMENTS_TITLE_MAX_CHARS),
      url,
    });
  }
  return [...found.values()].slice(0, ANSWER_ATTACHMENTS_MAX_SOURCES);
}

/** The files and media the server made for an answer, each job once. */
function filesOf({
  type,
  generationId,
  mediaGenerations,
}: z.infer<typeof storedSchema>): AnswerFile[] {
  const found = new Map<string, AnswerFile>();
  const add = (kind: AnswerFileKind, id: unknown): void => {
    const parsed = answerFileIdSchema.safeParse(id);
    if (parsed.success) found.set(`${kind}:${parsed.data}`, { id: parsed.data, kind });
  };
  if (type === 'file_generation') add('file', generationId);
  const direct = mediaKindSchema.safeParse(type.replace(/_generation$/u, ''));
  if (direct.success) add(direct.data, generationId);
  for (const media of entries(mediaGenerations, mediaSchema)) add(media.kind, media.id);
  return [...found.values()].slice(0, ANSWER_ATTACHMENTS_MAX_FILES);
}

/** What the server stored beside each saved answer; answers with nothing are left out. */
export function answerAttachments(
  messages: readonly { id: string; role: string; metadata?: unknown }[],
): readonly AnswerAttachments[] {
  return messages.flatMap((message) => {
    const stored = storedSchema.safeParse(message.metadata);
    if (message.role !== 'ASSISTANT' || !stored.success) return [];
    const sources = sourcesOf(stored.data.citations);
    const files = filesOf(stored.data);
    return sources.length + files.length === 0 ? [] : [{ files, messageId: message.id, sources }];
  });
}

/**
 * The saved message behind an answer that has just finished on screen: the newest answer, and only
 * when its words are the ones shown, so nothing is ever hung under another answer.
 */
export function liveAnswerId(
  messages: readonly { id: string; role: string; content: string }[],
  shown: string,
): string | undefined {
  // Newest first.
  const newest = messages.find((message) => message.role === 'ASSISTANT');
  const stored = newest?.content.trim() ?? '';
  return stored !== '' && shown.includes(stored) ? newest?.id : undefined;
}
