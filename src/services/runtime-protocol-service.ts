import {
  BackendRequestError,
  BackendSessionChangedError,
  BackendSessionExpiredError,
} from '../backend/backend-errors';
import {
  runtimeProtocolFallback,
  selectRuntimeProtocol,
  type RuntimeProtocolSelection,
  type RuntimeProtocolWireDescriptor,
} from '../core/runtime/runtime-negotiation';

interface RuntimeProtocolBackend {
  getRuntimeProtocol(signal?: AbortSignal): Promise<RuntimeProtocolWireDescriptor>;
}

/**
 * Whether a failed request says the server is old, rather than unreachable:
 * it answered that the route does not exist, or answered something unreadable.
 */
function answeredWithoutProtocol(error: BackendRequestError): boolean {
  return error.status === 404 || (error.status >= 200 && error.status < 300);
}

export class RuntimeProtocolService {
  /** One notice per old server: negotiation repeats on every settings change. */
  private noticeShown = false;

  constructor(
    private readonly backend: () => RuntimeProtocolBackend,
    private readonly onOutdatedServer: () => void = () => undefined,
  ) {}

  async negotiate(signal?: AbortSignal): Promise<RuntimeProtocolSelection> {
    try {
      const selection = selectRuntimeProtocol(await this.backend().getRuntimeProtocol(signal));
      if (selection.mode === 'runtime-v2') this.noticeShown = false;
      else this.noticeOutdatedServer();
      return selection;
    } catch (error: unknown) {
      signal?.throwIfAborted();
      if (
        error instanceof BackendSessionChangedError ||
        error instanceof BackendSessionExpiredError ||
        (error instanceof BackendRequestError && (error.status === 401 || error.status === 403))
      ) {
        throw error;
      }
      if (error instanceof BackendRequestError) {
        if (answeredWithoutProtocol(error)) this.noticeOutdatedServer();
        return runtimeProtocolFallback('endpoint-unavailable');
      }
      return runtimeProtocolFallback('malformed-descriptor');
    }
  }

  private noticeOutdatedServer(): void {
    if (this.noticeShown) return;
    this.noticeShown = true;
    this.onOutdatedServer();
  }
}
