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
/** The smallest side, in CSS pixels, a page is tested at. */
export const BROWSER_MIN_VIEWPORT = 200;
/** The window when no device is named. */
export const BROWSER_VIEWPORT = { width: 1280, height: 800 } as const;

/** `ar`, `ar-EG`, `zh-Hant-TW`: a language tag and nothing else. */
export const BROWSER_LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/u;

/** What a `device` object may hold. */
export const BROWSER_DEVICE_KEYS: ReadonlySet<string> = new Set([
  'name',
  'landscape',
  'zoom',
  'scheme',
  'locale',
  'rtl',
  'engine',
]);

/**
 * Lays the document out right to left before its own scripts run, and again if
 * the page writes its own direction over it. The number of corrections is
 * bounded, so a page that insists cannot be fought forever.
 */
export const BROWSER_RTL_SCRIPT = `(() => {
  let left = 20;
  const force = () => {
    const root = document.documentElement;
    if (!root || left === 0 || root.getAttribute('dir') === 'rtl') return;
    left -= 1;
    root.setAttribute('dir', 'rtl');
  };
  force();
  new MutationObserver(force).observe(document, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['dir'],
  });
})()`;
