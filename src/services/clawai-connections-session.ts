import { randomUUID } from 'node:crypto';

import { BackendRequestError, isBackendSessionBoundaryError } from '../backend/backend-errors';
import {
  AGENT_CALL_ID_PREFIX,
  AGENT_CONSENT_WAIT_MS,
  AGENT_MAX_CONSENT_ROUNDS,
  AGENT_SURFACE,
} from '../backend/clawai-connections-client.constants';
import { MCP_MAX_RESULT_TEXT_CHARACTERS } from '../core/mcp/mcp.constants';
import { redactText } from '../core/redaction';

import { askConsent } from './clawai-connections-consent';
import { toToolSummary } from './clawai-connections-tools';
import { CLAWAI_RESULT_CUT } from './clawai-connections.constants';

import type {
  AgentInvokeBody,
  AgentInvokeResponse,
  AgentSource,
  AgentTool,
} from '../backend/clawai-connections-client.types';
import type { McpContentSummary, McpSession, McpToolSummary } from '../core/mcp/mcp.types';
import type { ClawAiConnectionPorts, ClawAiSourceRef } from './clawai-connections.types';

const NO_PARTS: readonly string[] = [];

function summary(text: string, isError: boolean, truncated = false): McpContentSummary {
  return { text, truncated, isError, omittedParts: NO_PARTS };
}

/** Rejects when the user stops the run or the time is up; the server request itself cannot be cancelled. */
function withDeadline<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
  ms: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('The ClawAI connection did not answer in time.'));
    }, ms);
    const onAbort = (): void => {
      reject(new Error('The call was stopped.'));
    };
    if (signal?.aborted === true) onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    });
  });
}

function boundedText(text: string): { text: string; truncated: boolean } {
  const safe = redactText(text);
  if (safe.length <= MCP_MAX_RESULT_TEXT_CHARACTERS) return { text: safe, truncated: false };
  return {
    text: `${safe.slice(0, MCP_MAX_RESULT_TEXT_CHARACTERS)}${CLAWAI_RESULT_CUT}`,
    truncated: true,
  };
}

/**
 * One platform of the user's own ClawAI connections, as an MCP session. A call goes to the ClawAI server
 * (`POST /plugins/invoke`), which holds the platform account and runs the tool: this machine never sees a
 * platform token, a client id or a client secret. The result is untrusted text, like any server's.
 *
 * Risk is the server's and is only ever shown, never lowered: a tool's level is written in its description,
 * and every call already asks first in the extension (policy class R3) before it reaches this code.
 */
export class ClawAiConnectionSession implements McpSession {
  constructor(
    private readonly ref: ClawAiSourceRef,
    private readonly ports: ClawAiConnectionPorts,
  ) {}

  async listTools(signal?: AbortSignal): Promise<McpToolSummary[]> {
    const source = await this.source(signal);
    return source === undefined ? [] : source.tools.map((tool) => toToolSummary(tool, this.ports));
  }

  async callTool(
    name: string,
    args: Readonly<Record<string, unknown>>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<McpContentSummary> {
    const source = await this.source(signal);
    const { labels } = this.ports;
    if (source === undefined) return summary(labels.unavailable(this.ref.slug), true);
    const tool = source.tools.find((candidate) => candidate.name === name);
    if (tool === undefined) return summary(labels.noSuchTool(name), true);
    if (!source.connected || !tool.connected) {
      return summary(labels.notConnected(source.name), true);
    }
    try {
      return await this.run(source, tool, args, timeoutMs, signal);
    } catch (error: unknown) {
      if (isBackendSessionBoundaryError(error) || !(error instanceof BackendRequestError)) {
        throw error;
      }
      const code = error.code ?? `HTTP_${String(error.status)}`;
      return summary(labels.failed(source.name, code), true);
    }
  }

  dispose(): void {
    // Nothing is held open: every call is one request.
  }

  private async source(signal: AbortSignal | undefined): Promise<AgentSource | undefined> {
    const view = await this.ports.tools();
    signal?.throwIfAborted();
    return view?.sources.find(
      (candidate) => candidate.kind === this.ref.kind && candidate.id === this.ref.id,
    );
  }

  private body(
    source: AgentSource,
    tool: AgentTool,
    args: Readonly<Record<string, unknown>>,
  ): Omit<AgentInvokeBody, 'callId'> {
    const conversationId = this.ports.conversationId?.();
    return {
      ...(source.kind === 'PLUGIN' ? { installId: source.id } : { serverId: source.id }),
      toolName: tool.name,
      args,
      surface: AGENT_SURFACE,
      ...(conversationId === undefined ? {} : { conversationId }),
      // Repository text and earlier tool results may be in the agent's context: every write asks again.
      tainted: true,
    };
  }

  private async run(
    source: AgentSource,
    tool: AgentTool,
    args: Readonly<Record<string, unknown>>,
    timeoutMs: number,
    signal: AbortSignal | undefined,
  ): Promise<McpContentSummary> {
    const callId = this.ports.newCallId?.() ?? `${AGENT_CALL_ID_PREFIX}${randomUUID()}`;
    const base = this.body(source, tool, args);
    const send = (extra: Partial<AgentInvokeBody>): Promise<AgentInvokeResponse> =>
      withDeadline(this.ports.invoke({ ...base, callId, ...extra }), signal, timeoutMs);
    let response = await send({});
    for (let round = 0; round <= AGENT_MAX_CONSENT_ROUNDS; round += 1) {
      if (response.status !== 'CONSENT_REQUIRED') break;
      const consent = response.consent;
      if (consent?.requestId === undefined || round === AGENT_MAX_CONSENT_ROUNDS) {
        return summary(this.ports.labels.consentUnavailable(tool.name), true);
      }
      const verdict = await askConsent(
        { source, tool, consent, requestId: consent.requestId },
        this.ports,
        withConsentDeadline(signal),
      );
      if (verdict === 'DENIED') return summary(this.ports.labels.declined(tool.name), true);
      if (verdict === 'EXPIRED') return summary(this.ports.labels.consentExpired(tool.name), true);
      response = await send({ consentRequestId: consent.requestId });
    }
    return this.result(source, response);
  }

  private result(source: AgentSource, response: AgentInvokeResponse): McpContentSummary {
    const { text, truncated } = boundedText(response.content ?? '');
    if (response.status === 'OK') return summary(text, false, truncated || response.truncated);
    const failure = this.ports.labels.failed(source.name, response.errorCode ?? response.status);
    return summary(text === '' ? failure : `${failure}\n${text}`, true, truncated);
  }
}

function withConsentDeadline(signal: AbortSignal | undefined): AbortSignal {
  const deadline = AbortSignal.timeout(AGENT_CONSENT_WAIT_MS);
  return signal === undefined ? deadline : AbortSignal.any([signal, deadline]);
}
