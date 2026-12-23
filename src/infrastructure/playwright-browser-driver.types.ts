import type { BrowserEngine } from '../core/browser-engine.types';
import type { BrowserResolver } from '../sdk/browser-egress.types';
import type { EditorBrowserEgress } from './browser-session-egress.types';
import type { Browser } from 'playwright-core';

export interface PlaywrightBrowserDriverOptions {
  /** The editor shows the browser to the user; a test must set this so no window opens. */
  readonly headless?: boolean | undefined;
  /** The engine for a launch that names none, from the user's own settings; Chromium when absent. */
  readonly engine?: (() => BrowserEngine) | undefined;
  /** How host names are resolved; the system resolver when absent. */
  readonly resolve?: BrowserResolver | undefined;
}

/** A running browser with the guard every one of its connections passes. */
export interface LaunchedEditorBrowser {
  readonly browser: Browser;
  readonly engine: BrowserEngine;
  readonly egress: EditorBrowserEgress;
  /** What failed or was refused on the network, newest last. */
  readonly networkFailures: string[];
}
