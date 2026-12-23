import type { MediaAudioStyle, MediaFileType, MediaKind, MediaShape } from './media-creation.types';

export const MEDIA_TOOL_NAME = 'workspace.create-media';
export const MEDIA_SETTING = 'clawAI.tools.mediaCreationEnabled';

export const MEDIA_KINDS: readonly MediaKind[] = ['image', 'audio', 'video'];
export const MEDIA_SHAPES: readonly MediaShape[] = ['square', 'portrait', 'landscape'];

/** The server takes 4,000 characters; the rest is left for the sentence put in front. */
export const MEDIA_PROMPT_MAX_CHARS = 3_500;
export const MEDIA_PATH_MAX_CHARS = 1_024;
export const MEDIA_MODEL_MAX_CHARS = 310;
/** The server clamps a clip to this range; asking outside it would show a wrong number on the card. */
export const MEDIA_VIDEO_SECONDS = { min: 4, max: 8, standard: 4 } as const;

/** The models the chat route turns into a generation; the same patterns the server uses. */
export const MEDIA_MODEL_PATTERNS: readonly {
  readonly provider: string;
  readonly kind: MediaKind;
  readonly pattern: RegExp;
  readonly audioStyle?: MediaAudioStyle;
}[] = [
  {
    provider: 'GEMINI',
    kind: 'image',
    pattern:
      /^(?:models\/)?(?:gemini-[\w.-]*-image[\w.-]*|imagen-[\w.-]+|(?:gemini-)?nano-banana[\w.-]*)$/iu,
  },
  { provider: 'GROK', kind: 'image', pattern: /^(?:grok-imagine-image|grok-2-image)[\w.-]*$/iu },
  {
    provider: 'OPENAI',
    kind: 'image',
    pattern: /^(?:gpt-image|dall-e-\d|chatgpt-image)[\w.-]*$/iu,
  },
  { provider: 'GEMINI', kind: 'video', pattern: /^(?:models\/)?(?:veo|gemini-omni)-[\w.-]+$/iu },
  { provider: 'GROK', kind: 'video', pattern: /^grok-imagine-video[\w.-]*$/iu },
  {
    provider: 'GEMINI',
    kind: 'audio',
    pattern: /^(?:models\/)?gemini-[\w.-]*tts[\w.-]*$/iu,
    audioStyle: 'speech',
  },
  {
    provider: 'OPENAI',
    kind: 'audio',
    pattern: /^(?:tts-|gpt-[\w.-]*-tts)[\w.-]*$/iu,
    audioStyle: 'speech',
  },
  {
    provider: 'GEMINI',
    kind: 'audio',
    pattern: /^(?:models\/)?lyria-[\w.-]+$/iu,
    audioStyle: 'music',
  },
];

export const MEDIA_FILE_TYPES = {
  png: { kind: 'image', mimeType: 'image/png', extensions: ['.png'] },
  jpeg: { kind: 'image', mimeType: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
  webp: { kind: 'image', mimeType: 'image/webp', extensions: ['.webp'] },
  gif: { kind: 'image', mimeType: 'image/gif', extensions: ['.gif'] },
  mp3: { kind: 'audio', mimeType: 'audio/mpeg', extensions: ['.mp3'] },
  wav: { kind: 'audio', mimeType: 'audio/wav', extensions: ['.wav'] },
  mp4: { kind: 'video', mimeType: 'video/mp4', extensions: ['.mp4'] },
  webm: { kind: 'video', mimeType: 'video/webm', extensions: ['.webm'] },
} as const satisfies Readonly<Record<string, MediaFileType>>;

/** The most bytes a download may have; the server's own store takes 50 MB. */
export const MEDIA_MAX_BYTES: Readonly<Record<MediaKind, number>> = {
  image: 30 * 1024 * 1024,
  audio: 45 * 1024 * 1024,
  video: 45 * 1024 * 1024,
};

/** ISO media brands that are not video: still pictures and audio-only files. */
export const MEDIA_NOT_VIDEO_BRAND = /^(?:hei|hev|mif|msf|avi|M4A|M4B)/u;

export const MEDIA_ERROR_TEXT_CHARS = 500;

export const MEDIA_TOOL_DESCRIPTION =
  'Create one image, audio clip or short video with a model of the signed-in account and save it in the workspace. ' +
  "Call models first (free) and pass one of its ids as model. Each image, audio or video call uses the user's plan and is " +
  'asked about every time, so make one only when the user wants it. An existing file is never replaced. ' +
  'If the safety filter refuses, tell the user; do not try again with other words.';

export const MEDIA_TOOL_PROPERTIES = {
  model: { type: 'string', maxLength: MEDIA_MODEL_MAX_CHARS, description: 'An id from models.' },
  prompt: {
    type: 'string',
    maxLength: MEDIA_PROMPT_MAX_CHARS,
    description: 'What to make. For a speech model: the exact text to read aloud.',
  },
  path: {
    type: 'string',
    maxLength: MEDIA_PATH_MAX_CHARS,
    description:
      'New file, e.g. assets/logo.png. The extension is corrected to match the file made.',
  },
  seconds: {
    type: 'integer',
    minimum: MEDIA_VIDEO_SECONDS.min,
    maximum: MEDIA_VIDEO_SECONDS.max,
    description: 'Video only.',
  },
  shape: {
    type: 'string',
    enum: ['square', 'portrait', 'landscape'],
    description: 'Image, or video (no square). A wish; the result gives the real size.',
  },
} as const;
