import { deviceContextOptions, deviceProfile } from '../core/browser-device';
import { BROWSER_RTL_SCRIPT } from '../core/browser-device.constants';
import { browserEngine, engineLaunch, engineMissing } from '../core/browser-engine';
import { BROWSER_DEFAULT_ENGINE } from '../core/browser-engine.constants';
import { redactText } from '../core/redaction';
import { proveEngineGuard } from '../sdk/browser-engine-proof';

import { startEditorBrowserEgress } from './browser-session-egress';
import { BROWSER_REFUSAL_PREFIX } from './browser-session-egress.constants';

import type { BrowserEngine } from '../core/browser-engine.types';
import type { BrowserOperation, BrowserScope } from '../core/browser-operation';
import type { EditorBrowserEgress } from './browser-session-egress.types';
import type {
  LaunchedEditorBrowser,
  PlaywrightBrowserDriverOptions,
} from './playwright-browser-driver.types';
import type { Browser, BrowserContext } from 'playwright-core';

const DEFAULT_VIEWPORT = { width: 1440, height: 900 } as const;

async function startGuarded(
  start: { readonly engine: BrowserEngine; readonly headless: boolean },
  egress: EditorBrowserEgress,
  refusals: string[],
): Promise<Browser> {
  const { engine, headless } = start;
  const playwright = await import('playwright-core');
  const { family, options } = engineLaunch(engine, egress.launchOptions.proxy.server);
  const browser = await playwright[family]
    .launch({ ...options, headless })
    .catch((error: unknown) => {
      const missing = engineMissing(engine, error instanceof Error ? error.message : '');
      throw missing === undefined ? error : new Error(missing);
    });
  if (engine === BROWSER_DEFAULT_ENGINE) return browser;
  try {
    await proveEngineGuard(browser, engine, refusals);
  } catch (error: unknown) {
    await browser.close().catch(() => undefined);
    throw error;
  }
  refusals.length = 0;
  return browser;
}

/**
 * Starts the engine the call names, or the one in the user's settings, behind
 * the network guard. The allowed origins are opened only
 * after an engine that is not Playwright's own has been proven to obey it.
 */
export async function launchEditorBrowser(
  operation: BrowserOperation,
  scope: BrowserScope,
  options: PlaywrightBrowserDriverOptions,
): Promise<LaunchedEditorBrowser> {
  const engine = browserEngine(operation.engine ?? options.engine?.() ?? BROWSER_DEFAULT_ENGINE);
  // Visible by default, so the user can watch and take over.
  const headless = options.headless ?? false;
  const networkFailures: string[] = [];
  const egress = await startEditorBrowserEgress({
    resolve: options.resolve,
    onRefused: (reason) => networkFailures.push(redactText(`${BROWSER_REFUSAL_PREFIX}${reason}`)),
  });
  try {
    const browser = await startGuarded({ engine, headless }, egress, networkFailures);
    egress.allow(scope.privateOrigins);
    return { browser, egress, engine, networkFailures };
  } catch (error: unknown) {
    await egress.close();
    throw error;
  }
}

/** A context that looks like the device the call names, or a plain window of the given size. */
export async function newEditorContext(
  running: Pick<LaunchedEditorBrowser, 'browser' | 'engine'>,
  operation: BrowserOperation,
  scope: BrowserScope,
): Promise<BrowserContext> {
  const { device: asked, viewport } = operation;
  if (asked !== undefined && viewport !== undefined) {
    throw new Error('new-context takes "device" or "viewport", not both');
  }
  if (asked?.engine !== undefined) {
    throw new Error('Choose the browser with "engine" on launch, not in "device"');
  }
  const device = deviceProfile({ device: asked });
  const context = await running.browser.newContext({
    acceptDownloads: scope.allowDownloads,
    ...(device === undefined
      ? { viewport: viewport ?? { ...DEFAULT_VIEWPORT } }
      : deviceContextOptions(device, running.engine)),
  });
  if (device?.rtl === true) await context.addInitScript(BROWSER_RTL_SCRIPT);
  return context;
}
