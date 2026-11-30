import type { Agent } from 'node:http';

/** The proxy variables Node's own agent reads; its `proxyEnv`. */
export type EnvProxyVariables = Readonly<Record<string, string | undefined>>;

/** An agent for one request that can only go to the proxy it was given. */
export interface EnvProxyAgent {
  readonly agent: Agent;
  /** Whether this agent opened the request's connection, so the peer is the proxy. */
  readonly carries: () => boolean;
  /** Closes the connection, a tunnel that is still being set up included. */
  readonly destroy: () => void;
}
