import type { BROWSER_ENGINES } from './browser-engine.constants';

/** A browser the agent can ask for; `chrome` and `msedge` are the ones installed on this computer. */
export type BrowserEngine = (typeof BROWSER_ENGINES)[number];

/** What Playwright starts a guarded browser with. */
export interface BrowserLaunchOptions {
  readonly headless: true;
  readonly channel?: string;
  readonly executablePath?: string;
  readonly args: string[];
  readonly proxy: { readonly server: string; readonly bypass?: string };
  readonly firefoxUserPrefs?: Record<string, string | number | boolean>;
}

export interface BrowserEngineLaunch {
  /** The Playwright browser type that starts this engine. */
  readonly family: 'chromium' | 'firefox';
  readonly options: BrowserLaunchOptions;
}
