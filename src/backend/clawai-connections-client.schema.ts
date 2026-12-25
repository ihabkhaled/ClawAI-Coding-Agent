import { z } from 'zod';

const toolSchema = z.object({
  name: z.string().min(1).max(64),
  nativeName: z.string().min(1).max(128),
  title: z.string().max(200),
  description: z.string().max(2_000),
  inputSchema: z.record(z.string(), z.unknown()),
  riskLevel: z.enum(['READ', 'WRITE', 'DESTRUCTIVE']),
  connected: z.boolean(),
});

const sourceSchema = z.object({
  kind: z.enum(['PLUGIN', 'SERVER']),
  id: z.string().min(1).max(100),
  slug: z.string().min(1).max(100),
  name: z.string().max(200),
  state: z.enum(['READY', 'NOT_CONNECTED', 'DISABLED', 'NEEDS_REVIEW', 'UNAVAILABLE']),
  connected: z.boolean(),
  tools: z.array(toolSchema).max(500),
});

/** `GET /plugins/agent-tools`. Unknown fields are dropped, so a newer server does not break an older client. */
export const agentToolsSchema = z.object({
  planAllowed: z.boolean(),
  sources: z.array(sourceSchema).max(700),
  connectPath: z.string().startsWith('/').max(200),
  serversPath: z.string().startsWith('/').max(200),
});

const consentSchema = z.object({
  reason: z.string().max(100),
  argsHash: z.string().max(200),
  argsPreview: z.string().max(4_000),
  requestId: z.uuid().optional(),
  expiresAt: z.string().max(60).optional(),
  options: z
    .object({
      allowChat: z.boolean(),
      always: z.boolean(),
      alwaysNeedsConfirmation: z.boolean(),
    })
    .optional(),
});

/** The 200 answer of `POST /plugins/invoke`. */
export const agentInvokeSchema = z.object({
  callId: z.string().max(120),
  status: z.string().max(40),
  content: z.string().nullable(),
  truncated: z.boolean(),
  untrusted: z.boolean(),
  errorCode: z.string().max(100).nullable(),
  consent: consentSchema.nullable(),
});

/** `GET /plugins/consent-requests`: the open questions, as the web chat reads them after a reload. */
export const agentPendingConsentsSchema = z
  .array(
    z.object({
      id: z.uuid(),
      pluginName: z.string().max(200),
      toolName: z.string().max(128),
      toolTitle: z.string().max(200),
      riskLevel: z.enum(['READ', 'WRITE', 'DESTRUCTIVE']),
      argsPreview: z.string().max(4_000),
      options: z.object({
        allowChat: z.boolean(),
        always: z.boolean(),
        alwaysNeedsConfirmation: z.boolean(),
      }),
    }),
  )
  .max(100);

/** The decision answer carries nothing the client needs; it is read only to be sure it parsed. */
export const agentDecisionSchema = z.object({ status: z.string().max(40).optional() });
