import {
  BROWSER_DEVICE_KEYS,
  BROWSER_DEVICE_PRESETS,
  BROWSER_LOCALE_PATTERN,
  BROWSER_MAX_ZOOM,
  BROWSER_MIN_VIEWPORT,
  BROWSER_VIEWPORT,
} from './browser-device.constants';
import { browserEngine } from './browser-engine';

import type {
  BrowserDeviceContextOptions,
  BrowserDevicePreset,
  BrowserDeviceProfile,
} from './browser-device.types';
import type { BrowserEngine } from './browser-engine.types';

type Args = Readonly<Record<string, unknown>>;

const DEFAULT_SCREEN: BrowserDevicePreset = { ...BROWSER_VIEWPORT, scale: 1, touch: false };

function presetOf(name: unknown): BrowserDevicePreset {
  if (name === undefined) return DEFAULT_SCREEN;
  const preset = typeof name === 'string' ? BROWSER_DEVICE_PRESETS.get(name) : undefined;
  if (preset !== undefined) return preset;
  throw new Error(`"device.name" is one of: ${[...BROWSER_DEVICE_PRESETS.keys()].join(', ')}.`);
}

function zoomOf(value: unknown): number {
  if (value === undefined) return 1;
  if (typeof value === 'number' && value >= 1 && value <= BROWSER_MAX_ZOOM) return value;
  throw new Error(`"zoom" is a number from 1 to ${String(BROWSER_MAX_ZOOM)} (2 = 200%).`);
}

function landscapeOf(value: unknown): boolean {
  if (value === undefined || typeof value === 'boolean') return value === true;
  throw new Error('"landscape" is true or false.');
}

function schemeOf(value: unknown): Pick<BrowserDeviceProfile, 'colorScheme'> {
  if (value === undefined) return {};
  if (value === 'dark' || value === 'light') return { colorScheme: value };
  throw new Error('"scheme" is "dark" or "light".');
}

function localeOf(value: unknown): Pick<BrowserDeviceProfile, 'locale'> {
  if (value === undefined) return {};
  if (typeof value === 'string' && BROWSER_LOCALE_PATTERN.test(value)) return { locale: value };
  throw new Error('"locale" is a language tag such as "en-US" or "ar".');
}

function directionOf(value: unknown): Pick<BrowserDeviceProfile, 'rtl'> {
  if (value === undefined || value === false) return {};
  if (value === true) return { rtl: true };
  throw new Error('"rtl" is true or false.');
}

/** The sides as the device is held: landscape puts the long one across. */
function sidesOf(preset: BrowserDevicePreset, landscape: boolean): [number, number] {
  if (!landscape) return [preset.width, preset.height];
  return [Math.max(preset.width, preset.height), Math.min(preset.width, preset.height)];
}

/** The `device` object with nothing unexpected in it. */
function deviceSettings(value: unknown): Args {
  const plain = typeof value === 'object' && value !== null && !Array.isArray(value);
  if (plain && Object.keys(value).every((key) => BROWSER_DEVICE_KEYS.has(key))) {
    return value as Args;
  }
  throw new Error(`"device" is an object with only: ${[...BROWSER_DEVICE_KEYS].join(', ')}.`);
}

/**
 * The device `open` asked for, or `undefined` when it named none and the browser
 * stays as it is; naming only an engine changes no screen. Zoom works as in a
 * browser: the page gets fewer CSS pixels and each one covers more of the screen.
 */
export function deviceProfile(args: Args): BrowserDeviceProfile | undefined {
  if (args.device === undefined) return undefined;
  const settings = deviceSettings(args.device);
  if (settings.engine !== undefined && Object.keys(settings).length === 1) return undefined;
  const preset = presetOf(settings.name);
  const zoom = zoomOf(settings.zoom);
  const [across, down] = sidesOf(preset, landscapeOf(settings.landscape));
  const viewport = { width: Math.floor(across / zoom), height: Math.floor(down / zoom) };
  if (Math.min(viewport.width, viewport.height) < BROWSER_MIN_VIEWPORT) {
    throw new Error('That zoom leaves a screen too small to test on this device.');
  }
  return {
    viewport,
    deviceScaleFactor: preset.scale * zoom,
    isMobile: preset.touch,
    hasTouch: preset.touch,
    ...schemeOf(settings.scheme),
    ...localeOf(settings.locale),
    ...directionOf(settings.rtl),
  };
}

/** The engine the `device` object names, checked, or `undefined` when it names none. */
export function deviceEngine(args: Args): BrowserEngine | undefined {
  if (args.device === undefined) return undefined;
  const { engine } = deviceSettings(args.device);
  return engine === undefined ? undefined : browserEngine(engine);
}

/** The context options of a device. Firefox has no mobile mode; it keeps screen, density and touch. */
export function deviceContextOptions(
  device: BrowserDeviceProfile,
  engine: BrowserEngine,
): BrowserDeviceContextOptions {
  const { colorScheme, locale } = device;
  return {
    viewport: device.viewport,
    deviceScaleFactor: device.deviceScaleFactor,
    hasTouch: device.hasTouch,
    ...(engine === 'firefox' ? {} : { isMobile: device.isMobile }),
    ...(colorScheme === undefined ? {} : { colorScheme }),
    ...(locale === undefined ? {} : { locale }),
  };
}
