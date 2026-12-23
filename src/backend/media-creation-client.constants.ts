import type { MediaKind } from '../core/media-creation.types';

/** The web app's own interval. */
export const MEDIA_POLL_MS = 4_000;
/** The longest one creation may take, start to saved bytes. The web app stops watching at 15 minutes too. */
export const MEDIA_TOTAL_MS: Readonly<Record<MediaKind, number>> = {
  image: 6 * 60_000,
  audio: 6 * 60_000,
  video: 15 * 60_000,
};
export const MEDIA_MAX_READ_FAILURES = 5;
// invariant(safety): the file is already paid for, so a dropped connection gets a few tries before it is reported.
export const MEDIA_DOWNLOAD_ATTEMPTS = 3;
/** Looks for a generation that appeared while the conversation was being stopped. */
export const MEDIA_STOP_LOOKS = 3;

export const MEDIA_THREAD_TITLES: Readonly<Record<MediaKind, string>> = {
  image: 'Image from the coding agent',
  audio: 'Audio from the coding agent',
  video: 'Video from the coding agent',
};

export const MEDIA_ROUTES: Readonly<Record<MediaKind, string>> = {
  image: '/images',
  audio: '/audio',
  video: '/videos',
};
