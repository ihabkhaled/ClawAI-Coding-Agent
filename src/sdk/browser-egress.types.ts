/** Resolves a name to every address it has. */
export type BrowserResolver = (host: string) => Promise<readonly string[]>;

/** The address a connection may go to, or why it may not. */
export type BrowserEgressDecision =
  | {
      readonly address: string;
      /** Every address that was judged, when a tunnel may fall back between them. */
      readonly addresses?: readonly string[];
    }
  | { readonly refused: string };

/** Where the browser, or git, asked to connect. */
export interface BrowserEgressTarget {
  readonly host: string;
  readonly port: number;
}

/** What the egress proxy runs with. */
export interface BrowserEgressOptions {
  readonly allowHosts: readonly string[];
  /** Called with a sentence for every connection the policy refused. */
  readonly onRefused: (reason: string) => void;
  readonly resolve?: BrowserResolver | undefined;
  /** Replaces the browser's rule: the plugin git clone judges by its own. */
  readonly decide?: ((target: BrowserEgressTarget) => Promise<BrowserEgressDecision>) | undefined;
  /** Listens on this Unix socket instead of a loopback port. */
  readonly socketPath?: string | undefined;
  /** Lets the process end while the proxy is still listening. */
  readonly unref?: boolean | undefined;
}

/** A running egress proxy. */
export interface BrowserEgressProxy {
  /** The proxy address for the browser's `--proxy-server`, `http://127.0.0.1:<port>`; `unix:<path>` on a socket. */
  readonly server: string;
  /** Stops listening and drops every open connection. */
  readonly close: () => Promise<void>;
}
