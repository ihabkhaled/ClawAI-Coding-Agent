import { closeSession, openSession } from './browser-session';

import type { BrowserDeviceProfile } from './browser-device.types';
import type { BrowserLimits, BrowserSession, PlaywrightLoader } from './browser-session.types';

/** What the model is told about the device it is on. */
export function describeDevice(device: BrowserDeviceProfile): unknown {
  return { ...device.viewport, scale: device.deviceScaleFactor, touch: device.hasTouch };
}

/**
 * The browser to open the next page in. Pixel density, touch and language are
 * fixed when a browser starts, so another device means a new one. It keeps the
 * cookies and local storage, so a signed-in page stays signed in, and it keeps
 * what the run has already used, so switching devices resets no limit.
 */
export async function sessionFor(
  state: { session?: BrowserSession | undefined },
  device: BrowserDeviceProfile | undefined,
  start: { readonly limits: BrowserLimits; readonly loader: PlaywrightLoader },
): Promise<BrowserSession> {
  const current = state.session;
  if (current === undefined) {
    state.session = await openSession(start.limits, start.loader, { device });
    return state.session;
  }
  if (device === undefined || JSON.stringify(device) === JSON.stringify(current.device)) {
    return current;
  }
  const storageState = await current.context.storageState();
  state.session = undefined;
  await closeSession(current);
  const next = await openSession(start.limits, start.loader, { device, storageState });
  next.screenshots = current.screenshots;
  next.blockedPopups = current.blockedPopups;
  state.session = next;
  return next;
}
