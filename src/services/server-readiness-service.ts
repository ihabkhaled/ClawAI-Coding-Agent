import { z } from 'zod';

import { browserOrigin, isOriginAllowed, type BrowserScope } from '../core/browser-operation';
import { redactText } from '../core/redaction';
import { allowedHostEntries } from '../infrastructure/browser-session-egress';
import { egressDecision, systemBrowserResolver } from '../sdk/browser-egress-policy';

import { READINESS_ALLOW_HINT } from './server-readiness-service.constants';

import type { BrowserResolver } from '../sdk/browser-egress.types';

const readinessRequestSchema = z
  .object({
    url: z.url().max(4_096),
    attempts: z.number().int().min(1).max(20).default(6),
    intervalMs: z.number().int().min(50).max(30_000).default(500),
    requestTimeoutMs: z.number().int().min(100).max(60_000).default(3_000),
    expectedStatuses: z.array(z.number().int().min(100).max(599)).min(1).max(20).default([200]),
    processSessionId: z.string().min(8).max(200).optional(),
  })
  .strict();

export interface ReadinessProcessPort {
  evidence(
    sessionId: string,
    runId: string,
  ): {
    readonly running: boolean;
    readonly logs: string;
  };
}

export interface ServerReadinessReceipt {
  readonly ready: boolean;
  readonly urlOrigin: string;
  readonly attempts: number;
  readonly status?: number;
  readonly lastError?: string;
  readonly processRunning?: boolean;
  readonly processLogs?: string;
}

export class ServerReadinessService {
  constructor(
    private readonly scope: () => BrowserScope,
    private readonly processes: ReadinessProcessPort,
    private readonly request: typeof fetch = fetch,
    private readonly resolve: BrowserResolver = systemBrowserResolver,
  ) {}

  async wait(
    candidate: unknown,
    runId: string,
    signal?: AbortSignal,
  ): Promise<ServerReadinessReceipt> {
    const input = readinessRequestSchema.parse(candidate);
    if (!isOriginAllowed(input.url, this.scope())) {
      throw new Error('Readiness URL is outside the approved browser origins');
    }
    let lastError: string | undefined;
    let lastStatus: number | undefined;
    for (let attempt = 1; attempt <= input.attempts; attempt += 1) {
      signal?.throwIfAborted();
      const refusal = await this.refusal(input.url);
      if (refusal !== undefined) {
        // Judged again on the next attempt, so a name that did not resolve yet can.
        lastError = refusal;
        if (attempt < input.attempts) await this.delay(input.intervalMs, signal);
        continue;
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => {
        controller.abort(new Error('Readiness request timed out'));
      }, input.requestTimeoutMs);
      const abort = () => {
        controller.abort(signal?.reason);
      };
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const response = await this.request(input.url, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { accept: 'text/plain,application/json;q=0.9' },
        });
        lastStatus = response.status;
        if (input.expectedStatuses.includes(response.status)) {
          return this.receipt(input, runId, attempt, true, response.status);
        }
        lastError = `Unexpected HTTP status ${String(response.status)}`;
      } catch (error) {
        lastError = redactText(error instanceof Error ? error.message : 'Readiness request failed');
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', abort);
      }
      if (attempt < input.attempts) await this.delay(input.intervalMs, signal);
    }
    return this.receipt(input, runId, input.attempts, false, lastStatus, lastError);
  }

  /**
   * Why nothing may be sent to this address, or undefined. The browser's own
   * rule: a workspace value never opens a private address, whether it is written
   * as one or a public-looking name resolves to one, and a metadata endpoint
   * never opens. The request resolves the name again, so a name that changes its
   * answer in between is not caught.
   */
  private async refusal(value: string): Promise<string | undefined> {
    const url = new URL(value);
    const port = url.port === '' ? (url.protocol === 'https:' ? 443 : 80) : Number(url.port);
    const decision = await egressDecision(
      { host: url.hostname, port },
      allowedHostEntries(this.scope().privateOrigins),
      this.resolve,
    );
    if (!('refused' in decision)) return undefined;
    const [what = decision.refused] = decision.refused.split('. The operator');
    return redactText(`Readiness request refused: ${what}${READINESS_ALLOW_HINT}`);
  }

  private receipt(
    input: z.infer<typeof readinessRequestSchema>,
    runId: string,
    attempts: number,
    ready: boolean,
    status?: number,
    lastError?: string,
  ): ServerReadinessReceipt {
    const processEvidence =
      input.processSessionId === undefined
        ? undefined
        : this.processes.evidence(input.processSessionId, runId);
    return {
      ready,
      urlOrigin: browserOrigin(input.url),
      attempts,
      ...(status === undefined ? {} : { status }),
      ...(lastError === undefined ? {} : { lastError }),
      ...(processEvidence === undefined ? {} : { processRunning: processEvidence.running }),
      ...(processEvidence === undefined
        ? {}
        : { processLogs: redactText(processEvidence.logs).slice(-32_768) }),
    };
  }

  private async delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const finish = () => {
        signal?.removeEventListener('abort', abort);
        resolve();
      };
      const timer = setTimeout(finish, milliseconds);
      const abort = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        reject(signal?.reason instanceof Error ? signal.reason : new Error('Readiness cancelled'));
      };
      signal?.addEventListener('abort', abort, { once: true });
    });
  }
}
