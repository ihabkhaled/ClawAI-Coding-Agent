import type { BrowserDevicePreset } from './browser-device.types';

/** The screen sizes of the owner's device matrix. A phone or tablet has touch and dense pixels. */
export const BROWSER_DEVICE_PRESETS: ReadonlyMap<string, BrowserDevicePreset> = new Map([
  ['phone-s', { width: 320, height: 568, scale: 2, touch: true }],
  ['phone', { width: 390, height: 844, scale: 3, touch: true }],
  ['phone-l', { width: 430, height: 932, scale: 3, touch: true }],
  ['tablet', { width: 768, height: 1024, scale: 2, touch: true }],
  ['laptop', { width: 1280, height: 720, scale: 1, touch: false }],
  ['desktop', { width: 1440, height: 900, scale: 1, touch: false }],
  ['desktop-l', { width: 1920, height: 1080, scale: 1, touch: false }],
]);

export const BROWSER_MAX_ZOOM = 4;

/** `ar`, `ar-EG`, `zh-Hant-TW`: a language tag and nothing else. */
export const BROWSER_LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/u;

/** What the `device` object of `open` may hold. */
export const BROWSER_DEVICE_KEYS: ReadonlySet<string> = new Set([
  'name',
  'landscape',
  'zoom',
  'scheme',
  'locale',
]);
