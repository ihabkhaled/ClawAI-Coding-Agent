import { browserEngine } from '../core/browser-engine';

import { closeSession, openSession } from './browser-session';

import type { BrowserDeviceProfile } from '../core/browser-device.types';
import type { BrowserEngine } from '../core/browser-engine.types';
import type { BrowserLimits, BrowserSession, PlaywrightLoader } from './browser-session.types';

function describeDevice(device: BrowserDeviceProfile): Readonly<Record<string, unknown>> {
  return {
    ...device.viewport,
    scale: device.deviceScaleFactor,
    touch: device.hasTouch,
    ...(device.rtl === true ? { rtl: true } : {}),
  };
}

/** What the model is told about the engine and device it is on, when they are not the default. */
export function describeBrowser(
  session: Pick<BrowserSession, 'device' | 'engine'>,
): Readonly<Record<string, unknown>> {
  return {
    ...(session.device === undefined ? {} : { device: describeDevice(session.device) }),
    ...(session.engine === 'chromium' ? {} : { engine: session.engine }),
  };
}

/**
 * The browser to open the next page in. The engine, pixel density, touch and
 * language are fixed when a browser starts, so another one means a new browser.
 * It keeps the cookies and local storage, so a signed-in page stays signed in,
 * and it keeps what the run has already used, so switching resets no limit. The
 * old browser closes only once the new one runs: an engine that is not
 * installed costs the page nothing.
 */
export async function sessionFor(
  state: { session?: BrowserSession | undefined },
  wanted: {
    readonly device: BrowserDeviceProfile | undefined;
    readonly engine: BrowserEngine | undefined;
  },
  start: { readonly limits: BrowserLimits; readonly loader: PlaywrightLoader },
): Promise<BrowserSession> {
  const current = state.session;
  const engine = wanted.engine ?? current?.engine ?? browserEngine(start.limits.engine);
  if (current === undefined) {
    state.session = await openSession(start.limits, start.loader, {
      device: wanted.device,
      engine,
    });
    return state.session;
  }
  const device = wanted.device ?? current.device;
  if (engine === current.engine && JSON.stringify(device) === JSON.stringify(current.device)) {
    return current;
  }
  const storageState = await current.context.storageState();
  const next = await openSession(start.limits, start.loader, { device, engine, storageState });
  next.screenshots = current.screenshots;
  next.blockedPopups = current.blockedPopups;
  state.session = next;
  await closeSession(current);
  return next;
}
