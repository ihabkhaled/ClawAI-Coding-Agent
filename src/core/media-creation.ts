import { z } from 'zod';

import {
  MEDIA_FILE_TYPES,
  MEDIA_KINDS,
  MEDIA_MODEL_MAX_CHARS,
  MEDIA_MODEL_PATTERNS,
  MEDIA_NOT_VIDEO_BRAND,
  MEDIA_PATH_MAX_CHARS,
  MEDIA_PROMPT_MAX_CHARS,
  MEDIA_SHAPES,
  MEDIA_VIDEO_SECONDS,
} from './media-creation.constants';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from './workspace-path-policy';

import type {
  MediaCatalogRow,
  MediaCreationInput,
  MediaCreationRequest,
  MediaFileType,
  MediaKind,
  MediaModel,
} from './media-creation.types';

export const mediaArgumentsSchema = z.object({
  model: z.string().trim().min(1).max(MEDIA_MODEL_MAX_CHARS),
  prompt: z.string().trim().min(1).max(MEDIA_PROMPT_MAX_CHARS),
  path: z.string().trim().min(1).max(MEDIA_PATH_MAX_CHARS),
  seconds: z.number().int().min(MEDIA_VIDEO_SECONDS.min).max(MEDIA_VIDEO_SECONDS.max).optional(),
  shape: z.enum(['square', 'portrait', 'landscape']).optional(),
});

export function isMediaKind(value: string): value is MediaKind {
  return MEDIA_KINDS.some((kind) => kind === value);
}

/** The account's models that can make a file, in catalogue order, each once. */
export function mediaModelsFrom(rows: readonly MediaCatalogRow[]): readonly MediaModel[] {
  const found = new Map<string, MediaModel>();
  for (const row of rows) {
    if (row.lifecycle !== undefined && row.lifecycle !== 'ACTIVE') continue;
    const match = MEDIA_MODEL_PATTERNS.find(
      (entry) => entry.provider === row.provider.toUpperCase() && entry.pattern.test(row.modelKey),
    );
    const id = `${row.provider}/${row.modelKey}`;
    if (match === undefined || found.has(id)) continue;
    found.set(id, {
      id,
      kind: match.kind,
      provider: row.provider,
      model: row.modelKey,
      displayName: row.displayName ?? row.modelKey,
      ...(match.audioStyle === undefined ? {} : { audioStyle: match.audioStyle }),
    });
  }
  return [...found.values()];
}

/** The named model, or an error that says which ones there are. */
export function requireMediaModel(
  models: readonly MediaModel[],
  kind: MediaKind,
  id: string,
): MediaModel {
  const offered = models.filter((model) => model.kind === kind);
  const found = offered.find((model) => model.id === id);
  if (found !== undefined) return found;
  throw new Error(
    offered.length === 0
      ? `This account has no ${kind} model.`
      : `"${id}" is not one of this account's ${kind} models. Use: ${offered.map((model) => model.id).join(', ')}.`,
  );
}

/** Why the length or shape does not fit the kind, or undefined. */
export function mediaOptionProblem(
  kind: MediaKind,
  input: Pick<MediaCreationInput, 'seconds' | 'shape'>,
): string | undefined {
  if (input.seconds !== undefined && kind !== 'video') return '"seconds" is only for a video.';
  if (input.shape === undefined) return undefined;
  if (kind === 'audio') return '"shape" is not for audio.';
  if (!MEDIA_SHAPES.includes(input.shape)) return '"shape" is square, portrait or landscape.';
  return kind === 'video' && input.shape === 'square'
    ? 'A video is portrait or landscape, not square.'
    : undefined;
}

/**
 * The chat message that starts the generation.
 *
 * The server reads the length and the orientation from the words, the first
 * match winning, so ours go in front of the person's own text.
 */
export function mediaMessage(request: MediaCreationRequest): string {
  const { model, prompt, seconds, shape } = request;
  if (model.kind === 'image') {
    return `Generate an image${shape === undefined ? '' : ` in ${shape} format`}. ${prompt}`;
  }
  if (model.kind === 'video') {
    const length = String(seconds ?? MEDIA_VIDEO_SECONDS.standard);
    const frame = shape === 'portrait' ? 'vertical 9:16' : 'widescreen 16:9';
    return `Generate a ${length} second ${frame} video clip. ${prompt}`;
  }
  return model.audioStyle === 'music'
    ? `Create exactly one music clip as audio with the model ${model.model}. ${prompt}`
    : `Create exactly one speech audio clip with the model ${model.model}. Read this text aloud, word for word:\n\n${prompt}`;
}

function extensionOf(path: string): string {
  return /\.[a-z0-9]+$/iu.exec(path)?.[0].toLowerCase() ?? '';
}

function typesOf(kind: MediaKind): readonly MediaFileType[] {
  return Object.values(MEDIA_FILE_TYPES).filter((type) => type.kind === kind);
}

/**
 * Every file name a result may end up under. The format is known only after the
 * allowance is spent, so all of them are checked before it is.
 */
export function mediaPathCandidates(kind: MediaKind, requested: string): readonly string[] {
  const path = normalizeWorkspacePath(requested.trim());
  const extensions = typesOf(kind).flatMap((type) => type.extensions);
  const extension = extensionOf(path);
  if (!isSafeRelativeWorkspacePath(path)) {
    throw new Error('"path" must be a plain file path inside the workspace.');
  }
  if (!extensions.includes(extension)) {
    throw new Error(`"path" must end in ${extensions.join(', ')} for ${kind}.`);
  }
  const stem = path.slice(0, path.length - extension.length);
  if (stem === '' || stem.endsWith('/')) throw new Error('"path" needs a file name.');
  return [path, ...extensions.filter((entry) => entry !== extension).map((entry) => stem + entry)];
}

/** The asked-for name, with its extension corrected when the content is another format. */
export function mediaSavePath(requested: string, type: MediaFileType): string {
  const path = normalizeWorkspacePath(requested.trim());
  const extension = extensionOf(path);
  if (type.extensions.includes(extension)) return path;
  return `${path.slice(0, path.length - extension.length)}${type.extensions[0] ?? ''}`;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCodePoint(...bytes.subarray(start, start + length));
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return bytes.length > signature.length && signature.every((byte, index) => bytes[index] === byte);
}

function riffType(bytes: Uint8Array): MediaFileType | undefined {
  if (ascii(bytes, 0, 4) !== 'RIFF') return undefined;
  const form = ascii(bytes, 8, 4);
  if (form === 'WEBP') return MEDIA_FILE_TYPES.webp;
  return form === 'WAVE' ? MEDIA_FILE_TYPES.wav : undefined;
}

/** An MPEG layer III frame header: sync bits, then the layer. */
function isMp3Frame(bytes: Uint8Array): boolean {
  const second = bytes[1] ?? 0;
  return bytes[0] === 0xff && (second & 0xe0) === 0xe0 && (second & 0x06) === 0x02;
}

/** The type of a file from its first bytes. Its name and declared type are never trusted. */
export function sniffMediaType(bytes: Uint8Array): MediaFileType | undefined {
  if (bytes.length < 12) return undefined;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return MEDIA_FILE_TYPES.png;
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return MEDIA_FILE_TYPES.jpeg;
  if (['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6))) return MEDIA_FILE_TYPES.gif;
  if (ascii(bytes, 4, 4) === 'ftyp') {
    return MEDIA_NOT_VIDEO_BRAND.test(ascii(bytes, 8, 4)) ? undefined : MEDIA_FILE_TYPES.mp4;
  }
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return MEDIA_FILE_TYPES.webm;
  if (ascii(bytes, 0, 3) === 'ID3' || isMp3Frame(bytes)) return MEDIA_FILE_TYPES.mp3;
  return riffType(bytes);
}
