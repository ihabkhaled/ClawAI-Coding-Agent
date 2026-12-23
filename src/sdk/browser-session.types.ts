import type { BrowserDeviceProfile } from '../core/browser-device.types';
import type { BrowserEngine, BrowserLaunchOptions } from '../core/browser-engine.types';
import type { BrowserEgressProxy, BrowserResolver } from './browser-egress.types';
import type { Browser, BrowserContext, Page } from 'playwright-core';

/** The slice of `playwright-core` the tool launches with. */
export interface PlaywrightModule {
  readonly chromium: PlaywrightLauncher;
  readonly firefox?: PlaywrightLauncher;
}

export interface PlaywrightLauncher {
  readonly launch: (
    options: Partial<BrowserLaunchOptions> & { readonly headless: true },
  ) => Promise<Browser>;
}

/** Where `playwright-core` comes from; tests substitute it. */
export type PlaywrightLoader = () => Promise<PlaywrightModule>;

/** One console message worth reporting. */
export interface BrowserConsoleEntry {
  readonly type: string;
  readonly text: string;
}

/** One request that failed or was answered with an error status. */
export interface BrowserNetworkEntry {
  readonly method: string;
  readonly url: string;
  readonly status?: number;
  readonly failure?: string;
}

/** A live browser with its pages and the evidence it has collected. */
export interface BrowserSession {
  readonly browser: Browser;
  /** The only way the browser reaches the network; closed with it. */
  readonly proxy: BrowserEgressProxy;
  readonly context: BrowserContext;
  readonly engine: BrowserEngine;
  /** The device this browser was started as; `undefined` is the default desktop window. */
  readonly device: BrowserDeviceProfile | undefined;
  readonly pages: Page[];
  readonly console: BrowserConsoleEntry[];
  readonly network: BrowserNetworkEntry[];
  /** Requests the address check refused, so the model learns why a page looks broken. */
  readonly refused: string[];
  blockedPopups: number;
  screenshots: number;
}

/** How a browser is started: which engine, as which device, and with whose stored cookies and local storage. */
export interface BrowserSessionStart {
  readonly engine?: BrowserEngine | undefined;
  readonly device?: BrowserDeviceProfile | undefined;
  readonly storageState?: Awaited<ReturnType<BrowserContext['storageState']>> | undefined;
}

/** The resolved limits one tool instance runs under. */
export interface BrowserLimits {
  readonly allowHosts: readonly string[];
  readonly maxPages: number;
  readonly maxRunMs: number;
  /** The longest one call may take before the browser is closed. */
  readonly maxCallMs: number;
  readonly resolver: BrowserResolver | undefined;
  readonly scratchDirectory: string;
  readonly executablePath: string | undefined;
  /** The engine to use when a call names none, as the operator wrote it; checked on the first open. */
  readonly engine: string;
}

/** What a locator argument resolved to. */
export interface BrowserTarget {
  readonly kind: 'selector' | 'ref' | 'text';
  readonly value: string;
}

/** What the page reports about itself when a snapshot is taken. */
export interface BrowserPageFacts {
  readonly focus: string;
  readonly viewport: string;
  readonly overflow: boolean;
  /** What password fields hold; never shown to the model. */
  readonly secrets: readonly string[];
}
