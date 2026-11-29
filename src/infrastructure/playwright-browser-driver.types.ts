import type { BrowserResolver } from '../sdk/browser-egress.types';

export interface PlaywrightBrowserDriverOptions {
  /** The editor shows the browser to the user; a test must set this so no window opens. */
  readonly headless?: boolean | undefined;
  /** How host names are resolved; the system resolver when absent. */
  readonly resolve?: BrowserResolver | undefined;
}
