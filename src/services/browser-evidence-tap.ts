import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { BrowserCall, BrowserCallObserver } from './browser-evidence-tap.types';
import type { RuntimeToolExecutionOutput } from './runtime-tool-dispatcher';

const BROWSER_TOOL_NAME = 'workspace.browser';

/**
 * Where the browser evidence report learns what the agent did in the browser.
 *
 * Runtime events carry only a receipt, never a tool's output, so the router
 * hands each browser call past this point. It sits after policy and approval:
 * a refused call is never seen. An observer that throws is ignored, because a
 * report must never fail the browser check it describes.
 */
export class BrowserEvidenceTap {
  private readonly observers = new Set<BrowserCallObserver>();

  observe(observer: BrowserCallObserver): { dispose(): void } {
    this.observers.add(observer);
    return { dispose: () => void this.observers.delete(observer) };
  }

  async around(
    invocation: ToolInvocation,
    run: () => Promise<RuntimeToolExecutionOutput>,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== BROWSER_TOOL_NAME || this.observers.size === 0) return run();
    const sessionId = invocation.arguments.sessionId;
    const call: BrowserCall = {
      runId: invocation.runId,
      operation: invocation.operation,
      browserSessionId: typeof sessionId === 'string' ? sessionId : undefined,
    };
    this.tell((observer) => {
      observer.started(call);
    });
    try {
      const output = await run();
      this.tell((observer) => {
        observer.completed(call, output.structured);
      });
      return output;
    } catch (error: unknown) {
      this.tell((observer) => {
        observer.failed(call, error);
      });
      throw error;
    }
  }

  private tell(notify: (observer: BrowserCallObserver) => void): void {
    for (const observer of this.observers) {
      try {
        notify(observer);
      } catch {
        // The observer's problem, never the browser call's.
      }
    }
  }
}
