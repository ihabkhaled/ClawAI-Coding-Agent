import {
  BROWSER_CHROMIUM_ARGS,
  BROWSER_ENGINES,
  BROWSER_FIREFOX_GUARD_PREFS,
  BROWSER_GUARDED_ENGINES,
  BROWSER_NOT_INSTALLED_PATTERN,
  BROWSER_PROXY_BYPASS,
  BROWSER_WEBKIT_REFUSAL,
} from './browser-engine.constants';

import type { BrowserEngine, BrowserEngineLaunch } from './browser-engine.types';

/** The engine a name stands for; refuses an unknown one, and one the network rules cannot hold on. */
export function browserEngine(value: unknown): BrowserEngine {
  const engine = BROWSER_ENGINES.find((name) => name === value);
  if (engine === undefined) {
    throw new Error(`The browser engine is one of: ${BROWSER_GUARDED_ENGINES.join(', ')}.`);
  }
  if (engine === 'webkit') throw new Error(BROWSER_WEBKIT_REFUSAL);
  return engine;
}

/**
 * How an engine is started behind the egress proxy, without a window; the editor
 * alone shows one, so the user can take over. `executablePath` replaces
 * the bundled Chromium only: another engine started from it would not be the
 * engine that was asked for.
 */
export function engineLaunch(
  engine: BrowserEngine,
  proxyServer: string,
  executablePath?: string,
): BrowserEngineLaunch {
  const checked = browserEngine(engine);
  if (checked === 'firefox') {
    return {
      family: 'firefox',
      options: {
        headless: true,
        args: [],
        proxy: { server: proxyServer },
        firefoxUserPrefs: { ...BROWSER_FIREFOX_GUARD_PREFS },
      },
    };
  }
  const own = executablePath === undefined ? {} : { executablePath };
  return {
    family: 'chromium',
    options: {
      headless: true,
      ...(checked === 'chromium' ? own : { channel: checked }),
      args: [...BROWSER_CHROMIUM_ARGS],
      proxy: { server: proxyServer, bypass: BROWSER_PROXY_BYPASS },
    },
  };
}

/** The install command for an engine that is absent, or `undefined` when the failure is another one. */
export function engineMissing(engine: BrowserEngine, failure: string): string | undefined {
  if (!BROWSER_NOT_INSTALLED_PATTERN.test(failure)) return undefined;
  return (
    `The ${engine} browser is not installed. ` +
    `Install it with "npx playwright-core install ${engine}", then try again.`
  );
}
