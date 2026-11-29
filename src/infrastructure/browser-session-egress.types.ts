import type { BrowserResolver } from '../sdk/browser-egress.types';

export interface EditorBrowserEgressOptions {
  /** Called with a sentence for every connection the guard refused. */
  readonly onRefused: (reason: string) => void;
  readonly resolve?: BrowserResolver | undefined;
}

/** The network guard of one editor browser session. */
export interface EditorBrowserEgress {
  /** What the browser must be started with, so every connection passes the guard. */
  readonly launchOptions: {
    readonly proxy: { readonly server: string; readonly bypass: string };
    readonly args: string[];
  };
  /** Replaces the origins that may point inside this machine or network. */
  readonly allow: (origins: readonly string[]) => void;
  readonly close: () => Promise<void>;
}
