import { vi } from 'vitest';

import type {
  AgentInvokeResponse,
  AgentSource,
  AgentToolsView,
} from '../../src/backend/clawai-connections-client.types';
import type { UserQuestionAnswer, UserQuestionInput } from '../../src/core/user-question';
import type {
  ClawAiConnectionLabels,
  ClawAiConnectionPorts,
} from '../../src/services/clawai-connections.types';

export const INVOKE_URL = 'https://claw.example/api/v1/plugins/invoke';
export const REQUEST_ID = '3f2b8f0e-9d3c-4c52-8c52-5d8f1b3a9a10';

export const labels: ClawAiConnectionLabels = {
  notConnected: (platform) => `not connected: ${platform}`,
  unavailable: (platform) => `unavailable: ${platform}`,
  noSuchTool: (tool) => `no tool: ${tool}`,
  declined: (tool) => `declined: ${tool}`,
  consentUnavailable: (tool) => `no consent card: ${tool}`,
  consentExpired: (tool) => `expired: ${tool}`,
  failed: (platform, code) => `failed: ${platform} ${code}`,
  risk: (level) => `risk-${level.toLowerCase()}`,
  question: {
    header: 'ClawAI connection',
    text: (platform, tool, risk, preview) => `Allow ${tool} on ${platform} (${risk})\n${preview}`,
    allowOnce: 'Allow once',
    allowChat: 'Allow in this chat',
    always: 'Always allow',
    deny: 'Deny',
    allowOnceHelp: 'once',
    allowChatHelp: 'chat',
    alwaysHelp: 'always',
    denyHelp: 'deny',
  },
};

export function source(overrides: Partial<AgentSource> = {}): AgentSource {
  return {
    kind: 'PLUGIN',
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'github',
    name: 'GitHub',
    state: 'READY',
    connected: true,
    tools: [
      {
        name: 'list_issues',
        nativeName: 'plugin_github_list_issues',
        title: 'List issues',
        description: 'Lists issues.',
        inputSchema: { type: 'object', properties: { repo: { type: 'string' } } },
        riskLevel: 'READ',
        connected: true,
      },
      {
        name: 'create_issue',
        nativeName: 'plugin_github_create_issue',
        title: 'Create issue',
        description: 'Creates an issue.',
        inputSchema: { type: 'object' },
        riskLevel: 'WRITE',
        connected: true,
      },
    ],
    ...overrides,
  };
}

export function view(...sources: AgentSource[]): AgentToolsView {
  return {
    planAllowed: true,
    sources: sources.length === 0 ? [source()] : sources,
    connectPath: '/plugins/installed',
    serversPath: '/plugins/servers',
  };
}

export function okResponse(content = 'done', extra: Partial<AgentInvokeResponse> = {}) {
  return {
    callId: 'vsc-call-0001',
    status: 'OK',
    content,
    truncated: false,
    untrusted: true,
    errorCode: null,
    consent: null,
    ...extra,
  } satisfies AgentInvokeResponse;
}

export function consentResponse(
  options: { allowChat: boolean; always: boolean; alwaysNeedsConfirmation: boolean } = {
    allowChat: true,
    always: true,
    alwaysNeedsConfirmation: false,
  },
): AgentInvokeResponse {
  return {
    callId: 'vsc-call-0001',
    status: 'CONSENT_REQUIRED',
    content: null,
    truncated: false,
    untrusted: true,
    errorCode: null,
    consent: {
      reason: 'WRITE_REQUIRES_CONSENT',
      argsHash: 'sha256:abc',
      argsPreview: 'title: "Broken build"',
      requestId: REQUEST_ID,
      options,
    },
  };
}

export function ports(
  overrides: Partial<ClawAiConnectionPorts> & { answer?: UserQuestionAnswer } = {},
) {
  const asked: UserQuestionInput[] = [];
  const { answer, tools, invoke, decide, ask, ...rest } = overrides;
  const built = {
    tools: vi.fn(tools ?? (() => Promise.resolve<AgentToolsView | undefined>(view()))),
    invoke: vi.fn(invoke ?? (() => Promise.resolve<AgentInvokeResponse>(okResponse()))),
    decide: vi.fn(decide ?? (() => Promise.resolve())),
    ask: vi.fn(
      ask ??
        ((input: UserQuestionInput) => {
          asked.push(input);
          return Promise.resolve<UserQuestionAnswer>(
            answer ?? { kind: 'option', label: 'Allow once' },
          );
        }),
    ),
    labels,
    newCallId: () => 'vsc-call-0001',
    ...rest,
  } satisfies ClawAiConnectionPorts;
  return { ...built, asked };
}
