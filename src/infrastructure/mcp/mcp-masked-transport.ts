import { JsonRpcRemoteError } from '../../core/mcp/json-rpc';
import { maskDeep } from '../../core/mcp/mcp-credential';

import type { McpTransport } from '../../core/mcp/mcp.types';

/**
 * Any transport, with the user's token hidden in everything that comes back.
 *
 * It sits below `McpClient`, so results, tool lists, remote errors and local
 * failures are all masked before anything can show, log or store them.
 */
export class McpMaskedTransport implements McpTransport {
  constructor(
    private readonly inner: McpTransport,
    private readonly mask: (text: string) => string,
  ) {}

  async request(
    method: string,
    params: unknown,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<unknown> {
    try {
      return maskDeep(await this.inner.request(method, params, timeoutMs, signal), this.mask);
    } catch (error: unknown) {
      throw this.masked(error);
    }
  }

  async notify(method: string, params: unknown): Promise<void> {
    try {
      await this.inner.notify(method, params);
    } catch (error: unknown) {
      throw this.masked(error);
    }
  }

  setProtocolVersion(version: string): void {
    this.inner.setProtocolVersion?.(version);
  }

  dispose(): void {
    this.inner.dispose();
  }

  /** The error itself when it is clean; otherwise a new one, without the old stack or cause. */
  private masked(error: unknown): Error {
    if (!(error instanceof Error)) return new Error(this.mask(String(error)));
    const message = this.mask(error.message);
    if (message === error.message) return error;
    return error instanceof JsonRpcRemoteError
      ? new JsonRpcRemoteError(error.code, message)
      : new Error(message);
  }
}
