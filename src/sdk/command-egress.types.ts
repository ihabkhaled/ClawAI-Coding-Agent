import type { SandboxEgressRoute } from '../core/command-sandbox.types';
import type { BrowserEgressProxy, BrowserResolver } from './browser-egress.types';
import type { HttpHostRule } from './http-tool.types';

/** The domain rules, parsed. */
export interface CommandEgressRules {
  /** No allow list, or `*` in it: any public host, unless it is denied. */
  readonly anyPublic: boolean;
  readonly allow: readonly HttpHostRule[];
  readonly denyAll: boolean;
  readonly deny: readonly HttpHostRule[];
}

/** Injectable parts of the gate, so tests need no real sandbox. */
export interface CommandEgressGateOptions {
  readonly resolve?: BrowserResolver | undefined;
  /** Where the private socket directory is made; the system temp directory by default. */
  readonly temporaryDirectory?: string | undefined;
  /** The Node executable that runs the relay; this process's own by default. */
  readonly relayExecutable?: string | undefined;
}

/** A proxy that is listening, and what must be removed with it. */
export interface RunningEgressProxy {
  readonly proxy: BrowserEgressProxy;
  readonly route: SandboxEgressRoute;
  readonly removeFiles: () => void;
}
