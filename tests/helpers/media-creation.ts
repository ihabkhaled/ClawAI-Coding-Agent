import { mediaModelsFrom } from '../../src/core/media-creation';

import type { MediaCreationTransport } from '../../src/backend/media-creation-client.types';
import type { MediaKind, MediaModel } from '../../src/core/media-creation.types';

export const MEDIA_MODELS = mediaModelsFrom([
  { provider: 'GEMINI', modelKey: 'gemini-2.5-flash-image', displayName: 'Flash Image' },
  { provider: 'GEMINI', modelKey: 'gemini-omni-1.1-flash' },
  { provider: 'OPENAI', modelKey: 'gpt-4o-mini-tts' },
  { provider: 'GEMINI', modelKey: 'lyria-3-clip' },
]);

export function mediaModel(kind: MediaKind): MediaModel {
  const found = MEDIA_MODELS.find((model) => model.kind === kind);
  if (found === undefined) throw new Error(`no ${kind} model in the fixture`);
  return found;
}

function padded(...head: readonly number[]): Uint8Array {
  return Uint8Array.from([...head, ...new Array<number>(32).fill(0)]);
}

const codes = (value: string): number[] => [...Buffer.from(value, 'latin1')];

export const PNG = padded(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
export const JPEG = padded(0xff, 0xd8, 0xff, 0xe0);
export const MP3 = padded(...codes('ID3'));
export const WAV = padded(...codes('RIFF'), 0, 0, 0, 0, ...codes('WAVE'));
export const MP4 = padded(0, 0, 0, 0x20, ...codes('ftypisom'));
export const HTML = Uint8Array.from(codes('<!doctype html><script>alert(1)</script>'));

/** A server that makes one PNG; each test replaces the calls it is about. */
export function fakeTransport(
  changes: Partial<MediaCreationTransport> = {},
): MediaCreationTransport {
  return {
    catalog: () => Promise.resolve(MEDIA_MODELS),
    openThread: () => Promise.resolve('thread-1'),
    send: () => Promise.resolve(),
    messages: () =>
      Promise.resolve([
        { role: 'USER', content: 'x' },
        {
          role: 'ASSISTANT',
          content: '',
          metadata: { type: 'image_generation', generationId: 'gen-1' },
        },
      ]),
    stopThread: () => Promise.resolve(),
    row: () =>
      Promise.resolve({
        status: 'COMPLETED',
        model: 'gemini-2.5-flash-image',
        assets: [{ downloadUrl: '/api/v1/files/download/file-1', width: 1024, height: 768 }],
      }),
    cancel: () => Promise.resolve(),
    download: () => Promise.resolve(PNG),
    ...changes,
  };
}
