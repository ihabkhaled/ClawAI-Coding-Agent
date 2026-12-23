import { describe, expect, it } from 'vitest';

import {
  mediaMessage,
  mediaModelsFrom,
  mediaOptionProblem,
  mediaPathCandidates,
  mediaSavePath,
  requireMediaModel,
  sniffMediaType,
} from '../../src/core/media-creation';
import { mediaProblemOf, readMediaReply, readMediaRow } from '../../src/core/media-creation-reply';
import { mediaToolResult } from '../../src/core/media-creation-result';
import { MEDIA_FILE_TYPES } from '../../src/core/media-creation.constants';
import {
  HTML,
  JPEG,
  MEDIA_MODELS,
  mediaModel,
  MP3,
  MP4,
  PNG,
  WAV,
} from '../helpers/media-creation';

describe('media models', () => {
  it('keeps only models that make a file, with their kind', () => {
    const models = mediaModelsFrom([
      { provider: 'GEMINI', modelKey: 'gemini-2.5-pro' },
      { provider: 'GEMINI', modelKey: 'gemini-2.5-flash-image' },
      { provider: 'GROK', modelKey: 'grok-imagine-video' },
      { provider: 'OPENAI', modelKey: 'tts-1' },
      { provider: 'GEMINI', modelKey: 'lyria-3-clip' },
      { provider: 'GEMINI', modelKey: 'veo-3', lifecycle: 'DEPRECATED' },
      { provider: 'OLLAMA', modelKey: 'gpt-image-1' },
    ]);
    expect(models.map(({ id, kind, audioStyle }) => [id, kind, audioStyle])).toEqual([
      ['GEMINI/gemini-2.5-flash-image', 'image', undefined],
      ['GROK/grok-imagine-video', 'video', undefined],
      ['OPENAI/tts-1', 'audio', 'speech'],
      ['GEMINI/lyria-3-clip', 'audio', 'music'],
    ]);
  });

  it('refuses a model of another kind or one the account does not have', () => {
    const image = mediaModel('image').id;
    expect(requireMediaModel(MEDIA_MODELS, 'image', image).id).toBe(image);
    expect(() => requireMediaModel(MEDIA_MODELS, 'video', image)).toThrow('video models');
    expect(() => requireMediaModel([], 'video', image)).toThrow('no video model');
  });
});

describe('media message', () => {
  it('puts the length and shape before the words of the person', () => {
    const message = mediaMessage({
      model: mediaModel('video'),
      prompt: 'A 30 second story',
      seconds: 6,
      shape: 'landscape',
    });
    // The server takes the first length it finds.
    expect(/\b(\d{1,2})\s*second/u.exec(message)?.[1]).toBe('6');
    expect(message).toContain('16:9');
    expect(mediaMessage({ model: mediaModel('video'), prompt: 'x', shape: 'portrait' })).toContain(
      '4 second vertical 9:16',
    );
  });

  it('names the audio model, because the server chooses one otherwise', () => {
    expect(mediaMessage({ model: mediaModel('audio'), prompt: 'Hello' })).toContain(
      'gpt-4o-mini-tts',
    );
  });

  it('refuses options that do not fit the kind', () => {
    expect(mediaOptionProblem('image', { seconds: 5 })).toBeDefined();
    expect(mediaOptionProblem('audio', { shape: 'square' })).toBeDefined();
    expect(mediaOptionProblem('video', { shape: 'square' })).toBeDefined();
    expect(mediaOptionProblem('video', { seconds: 5, shape: 'portrait' })).toBeUndefined();
  });
});

describe('media paths', () => {
  it('lists every name the result could get', () => {
    expect(mediaPathCandidates('image', './art/logo.png')).toEqual([
      'art/logo.png',
      'art/logo.jpg',
      'art/logo.jpeg',
      'art/logo.webp',
      'art/logo.gif',
    ]);
  });

  it.each(['../logo.png', '/etc/logo.png', 'C:/logo.png', '.git/logo.png', 'run.js', 'a/.png'])(
    'refuses %s',
    (path) => {
      expect(() => mediaPathCandidates('image', path)).toThrow();
    },
  );

  it('corrects the extension to match the content', () => {
    expect(mediaSavePath('art/logo.png', MEDIA_FILE_TYPES.jpeg)).toBe('art/logo.jpg');
    expect(mediaSavePath('art/logo.jpeg', MEDIA_FILE_TYPES.jpeg)).toBe('art/logo.jpeg');
  });
});

describe('media content', () => {
  it('knows each type by its bytes', () => {
    const types = [PNG, JPEG, MP3, WAV, MP4].map((bytes) => sniffMediaType(bytes)?.mimeType);
    expect(types).toEqual(['image/png', 'image/jpeg', 'audio/mpeg', 'audio/wav', 'video/mp4']);
  });

  it('does not take a web page, a still picture in a video box or a stub for media', () => {
    const heic = Uint8Array.from(MP4);
    heic.set(Buffer.from('heic'), 8);
    for (const bytes of [HTML, heic, PNG.slice(0, 8), new Uint8Array()]) {
      expect(sniffMediaType(bytes)).toBeUndefined();
    }
  });
});

describe('media replies', () => {
  it('finds the generation in either form the server stores', () => {
    const direct = { type: 'video_generation', generationId: 'g1' };
    expect(readMediaReply('video', { content: '', metadata: direct })).toEqual({
      started: true,
      generationId: 'g1',
    });
    const listed = {
      mediaGenerations: [
        { kind: 'image', id: 'i' },
        { kind: 'audio', id: 'a' },
      ],
    };
    expect(readMediaReply('audio', { content: 'Done', metadata: listed })).toEqual({
      started: true,
      generationId: 'a',
    });
  });

  it('never takes an id that could change the address', () => {
    const metadata = { type: 'image_generation', generationId: '../../users/me' };
    expect(readMediaReply('image', { content: 'x', metadata })).toMatchObject({ started: false });
  });

  it('separates a refusal, a plan limit and an answer without a file', () => {
    const failed = { error: true, errorCode: 'IMAGE_CONTENT_REJECTED' };
    expect(readMediaReply('image', { content: 'No', metadata: failed })).toMatchObject({
      code: 'REFUSED',
      text: 'No',
    });
    const plan = { type: 'plan_feature_disabled' };
    expect(readMediaReply('image', { content: 'Upgrade', metadata: plan })).toMatchObject({
      code: 'PLAN',
    });
    expect(readMediaReply('audio', { content: 'Hi', metadata: null })).toMatchObject({
      code: 'NOT_MADE',
      text: 'Hi',
    });
    expect(mediaProblemOf('PROVIDER_DOWN')).toBe('FAILED');
  });

  it('reads the newest row, and only the own file route', () => {
    const latest = {
      status: 'COMPLETED',
      asset: { downloadUrl: '/api/v1/files/download/f1' },
      durationSeconds: 5,
    };
    expect(readMediaRow({ status: 'FAILED', latest })).toMatchObject({
      state: 'completed',
      fileId: 'f1',
      seconds: 5,
    });
    for (const downloadUrl of ['https://evil.test/f', '/api/v1/files/download/../x', '//evil/x']) {
      expect(readMediaRow({ status: 'COMPLETED', asset: { downloadUrl } }).fileId).toBeUndefined();
    }
    expect(() => readMediaRow('<html>')).toThrow();
  });
});

describe('media result', () => {
  it('says when the server used another model, and nothing about money', () => {
    const result = mediaToolResult(
      { model: mediaModel('image'), prompt: 'x' },
      {
        bytes: JPEG,
        type: MEDIA_FILE_TYPES.jpeg,
        row: readMediaRow({ status: 'COMPLETED', model: 'grok-imagine-image' }),
      },
      'a.jpg',
      'a.png',
    );
    expect(result).toMatchObject({
      saved: 'a.jpg',
      requestedPath: 'a.png',
      model: 'grok-imagine-image',
      note: expect.stringContaining('gemini-2.5-flash-image') as string,
    });
    expect(JSON.stringify(result)).not.toMatch(/cost|charge|\$/iu);
    expect(Object.values(result)).not.toContain(undefined);
  });
});
