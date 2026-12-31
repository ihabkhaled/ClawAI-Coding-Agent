import { z } from 'zod';

import { tokenPairSchema } from '../core/session-vault';

import type { RuntimeProtocolWireDescriptor } from '../core/runtime/runtime-negotiation';

const runtimeVersionSchema = z
  .string()
  .regex(/^\d+\.\d+$/u)
  .max(20);

/** An optional run-start field: one this client cannot read is simply not offered. */
const offered = z.boolean().optional().catch(undefined);

export const runtimeProtocolWireDescriptorSchema: z.ZodType<RuntimeProtocolWireDescriptor> = z
  // Not `.strict()`: a newer server adds fields, and refusing one moved every installed client to
  // the older engine. An unknown field is dropped; a known one that is missing or wrong still fails.
  .object({
    startFields: z
      .object({
        approvalCards: offered,
        chatTurn: offered,
        clientIntent: offered,
        emptyReadOnlyCatalog: offered,
        longPrompt: offered,
        outsideReading: offered,
        readOnly: offered,
        research: offered,
        routingMode: offered,
        workspaceContext: offered,
      })
      .optional()
      .catch(undefined),
    versions: z.array(runtimeVersionSchema).min(1).max(8),
    preferred: runtimeVersionSchema,
    transports: z.array(z.string().min(1).max(30)).min(1).max(8),
    features: z.object({
      capabilityManifest: z.boolean(),
      orderedRunEvents: z.boolean(),
      toolExecution: z.boolean(),
    }),
    limits: z.object({
      maxEventBytes: z.number().int().min(1_024).max(16_777_216),
      maxActiveRuns: z.number().int().min(1).max(256),
    }),
  })
  .superRefine((descriptor, context) => {
    if (!descriptor.versions.includes(descriptor.preferred)) {
      context.addIssue({
        code: 'custom',
        message: 'Preferred runtime protocol version is not supported',
        path: ['preferred'],
      });
    }
    if (new Set(descriptor.versions).size !== descriptor.versions.length) {
      context.addIssue({
        code: 'custom',
        message: 'Runtime protocol versions must be unique',
        path: ['versions'],
      });
    }
  });

export const authUserSchema = z
  .object({
    id: z.string(),
    email: z.email(),
    username: z.string(),
    role: z.string(),
    permissions: z.array(z.string()),
    mustChangePassword: z.boolean(),
    languagePreference: z.string(),
    appearancePreference: z.string(),
  })
  .loose();

export const refreshResultSchema = z.object({
  tokens: tokenPairSchema,
});

export const vscodeAuthorizationInitResultSchema = z.object({
  authorizationPath: z.string().startsWith('/'),
  expiresIn: z.number().int().positive(),
  requestId: z.string().min(32),
});

export const userProfileSchema = z
  .object({
    id: z.string(),
    email: z.email(),
    username: z.string(),
    role: z.string(),
    permissions: z.array(z.string()),
    mustChangePassword: z.boolean(),
    languagePreference: z.string(),
    appearancePreference: z.string(),
  })
  .loose();

export const routerModelSchema = z
  .object({
    id: z.string(),
    provider: z.string(),
    modelKey: z.string(),
    displayName: z.string(),
    isLocal: z.boolean(),
    isExecutionCapable: z.boolean(),
    lifecycle: z.string(),
    supportsStreaming: z.boolean().nullable().optional(),
    supportsTools: z.boolean().nullable().optional(),
    supportsStructuredOutput: z.boolean().nullable().optional(),
    supportsVision: z.boolean().nullable().optional(),
    contextWindowTokens: z.number().int().nullable().optional(),
    maxContextTokens: z.number().int().nullable().optional(),
  })
  .loose();

export const connectorModelSchema = z
  .object({
    id: z.string(),
    connectorId: z.string(),
    provider: z.string(),
    modelKey: z.string(),
    displayName: z.string(),
    lifecycle: z.string(),
    supportsStreaming: z.boolean(),
    supportsTools: z.boolean(),
    supportsVision: z.boolean(),
    supportsAudio: z.boolean(),
    supportsStructuredOutput: z.boolean(),
    maxContextTokens: z.number().int().nullable(),
  })
  .loose();

export const localOllamaModelSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    tag: z.string(),
    family: z.string().nullable(),
    isInstalled: z.boolean(),
  })
  .loose();

export const localFrontierModelSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    tag: z.string(),
    displayName: z.string(),
    parameterCount: z.string(),
    contextLength: z.number().int().positive(),
    downloadStatus: z.string(),
  })
  .loose();

export const localFrontierListSchema = z.object({
  data: z.array(localFrontierModelSchema),
  total: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
});

export const paginationMetaSchema = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  totalPages: z.number().int().nonnegative(),
});

export function paginatedSchema<T extends z.ZodType>(itemSchema: T) {
  return z.object({
    data: z.array(itemSchema),
    meta: paginationMetaSchema,
  });
}

export const threadSchema = z
  .object({
    id: z.string(),
    title: z.string().nullable().optional(),
    // Both already exist on the thread contract; the extension simply never
    // read them, so archived conversations stayed in the history list.
    isArchived: z.boolean().optional(),
    isPinned: z.boolean().optional(),
    routingMode: z.string().optional(),
    preferredProvider: z.string().nullable().optional(),
    preferredModel: z.string().nullable().optional(),
    createdAt: z.union([z.string(), z.date()]).optional(),
    updatedAt: z.union([z.string(), z.date()]).optional(),
    _count: z
      .object({
        messages: z.number().int().nonnegative(),
      })
      .optional(),
  })
  .loose();

export const messageSchema = z
  .object({
    id: z.string(),
    threadId: z.string(),
    role: z.string(),
    content: z.string(),
    provider: z.string().nullable().optional(),
    model: z.string().nullable().optional(),
    inputTokens: z.number().int().nullable().optional(),
    outputTokens: z.number().int().nullable().optional(),
    latencyMs: z.number().int().nullable().optional(),
    metadata: z
      .object({
        modelDisplayName: z.string().max(255).optional(),
        transcriptHidden: z.boolean().optional(),
      })
      .loose()
      .nullable()
      .optional(),
    status: z.string().optional(),
    createdAt: z.union([z.string(), z.date()]).optional(),
  })
  .loose();

/**
 * `GET /chat-messages/thread/:id`. The backend moved this route from page
 * offsets to a cursor (`meta.nextBefore`, newest first), which dropped `page`
 * and `totalPages`. Reading it with `paginatedSchema` failed every history
 * load, so this accepts the cursor form and the old one. Only `total` and
 * `limit` are relied on; the rest is optional and never read.
 */
export const messagePageSchema = z
  .object({
    data: z.array(messageSchema),
    meta: z
      .object({
        total: z.number().int().nonnegative(),
        limit: z.number().int().positive(),
        nextBefore: z.string().nullable().optional(),
        page: z.number().int().positive().optional(),
        totalPages: z.number().int().nonnegative().optional(),
      })
      .loose(),
  })
  .loose();

export const uploadedFileSchema = z
  .object({
    id: z.string().min(1),
    filename: z.string().optional(),
    mimeType: z.string().optional(),
    sizeBytes: z.number().int().nonnegative().optional(),
  })
  .loose();

export const parallelModelResponseSchema = z
  .object({
    provider: z.string(),
    model: z.string(),
    content: z.string(),
    latencyMs: z.number().nonnegative(),
    inputTokens: z.number().int().nullable(),
    outputTokens: z.number().int().nullable(),
    status: z.enum(['completed', 'failed', 'timeout']),
    errorMessage: z.string().nullable(),
    judgeReview: z.unknown().nullable().optional(),
  })
  .loose();

export const parallelResponseSchema = z
  .object({
    messageId: z.string(),
    threadId: z.string(),
    prompt: z.string(),
    responses: z.array(parallelModelResponseSchema).max(5),
    totalLatencyMs: z.number().nonnegative(),
    completedCount: z.number().int().nonnegative(),
    failedCount: z.number().int().nonnegative(),
    judgeEnabled: z.boolean(),
    judgeModel: z.string().nullable(),
  })
  .loose();

export const entitlementsSchema = z
  .object({
    userId: z.string(),
    role: z.string(),
    isAdmin: z.boolean(),
    permissions: z.array(z.string()),
    plan: z
      .object({
        id: z.string(),
        slug: z.string(),
        name: z.string(),
        featureGates: z.record(z.string(), z.unknown()),
      })
      .nullable(),
    allowedModels: z.array(
      z
        .object({
          provider: z.string(),
          model: z.string(),
          isAllowed: z.boolean(),
          allowAsPrimary: z.boolean(),
          allowAsFallback: z.boolean(),
          allowAsJudge: z.boolean(),
          allowInCompare: z.boolean(),
          dailyTokenLimitOverride: z.number().nullable(),
        })
        .loose(),
    ),
    allowedProviders: z.array(z.string()),
    quota: z.object({
      dailyLimit: z.number(),
      used: z.number(),
      remaining: z.number(),
      unlimited: z.boolean(),
    }),
  })
  .loose();

const usageWindowSchema = z.object({
  used: z.number(),
  limit: z.number().nullable(),
  remaining: z.number().nullable(),
  periodKey: z.string(),
});

export const usageSchema = z
  .object({
    day: usageWindowSchema,
    week: usageWindowSchema,
    month: usageWindowSchema,
    features: z.array(
      z
        .object({
          feature: z.string(),
          allowed: z.boolean(),
          limit: z.number().nullable(),
          used: z.number(),
          remaining: z.number().nullable(),
          window: z.string().nullable(),
        })
        .loose(),
    ),
  })
  .loose();

export type AuthUser = z.infer<typeof authUserSchema>;
export type RouterModel = z.infer<typeof routerModelSchema>;
export type ConnectorModel = z.infer<typeof connectorModelSchema>;
export type LocalOllamaModel = z.infer<typeof localOllamaModelSchema>;
export type LocalFrontierModel = z.infer<typeof localFrontierModelSchema>;
export type ChatThread = z.infer<typeof threadSchema>;
export type ChatMessage = z.infer<typeof messageSchema>;
export type UploadedFile = z.infer<typeof uploadedFileSchema>;
export type ParallelResponse = z.infer<typeof parallelResponseSchema>;
/**
 * The policy an organization imposes on this client.
 *
 * Unsigned on purpose. Every field narrows and none widens, so a forged policy
 * could only refuse work, never grant it — the same reason the project policy
 * file may not carry an `allow`. Entitlements, which gate money, already arrive
 * over the same authenticated channel. `enterprise-policy.ts` keeps its
 * signature verification for a future distribution that must also survive a
 * compromised backend; nothing here needs it yet.
 */
export const organizationPolicySchema = z
  .object({
    allowedTools: z.array(z.string().max(200)).max(256),
    allowedModels: z.array(z.string().max(200)).max(1_000),
    maximumRisk: z.enum(['R0', 'R1', 'R2', 'R3', 'R4']),
    deniedEffects: z.array(z.string().max(100)).max(20),
    requireApproval: z.array(z.string().max(100)).max(20),
    maximumRetentionDays: z.number().int().min(0).max(3_650),
    minimumPermissionMode: z.enum(['PLAN', 'ASK', 'AUTO_EDIT', 'AUTONOMOUS_SCOPED']).nullable(),
    /**
     * MCP server allow and deny patterns. Unknown here on purpose and parsed by
     * `readMcpServerPolicy`, which reads a malformed block as deny-everything:
     * a strict shape here would instead drop the whole organization policy.
     */
    mcpServers: z.unknown().optional(),
    /**
     * F053 organization deny rules and trust lists. Unknown here for the same
     * reason as `mcpServers`; `policy-v2.ts` parses them at evaluation, where
     * a malformed block fails the call closed instead of dropping the policy.
     */
    rules: z.unknown().optional(),
    trust: z.unknown().optional(),
    /**
     * `desktop.screen` (ADR 0010). Unknown here for the same reason as `mcpServers`;
     * `desktop-screen-gate.ts` reads anything but the word `allow` as off.
     */
    desktopUse: z.unknown().optional(),
    /**
     * The only plugin marketplaces members may install from. Unknown here for
     * the same reason as `mcpServers`; `plugin-marketplace-policy.ts` reads a
     * malformed list as refusing every marketplace.
     */
    allowedPluginMarketplaces: z.unknown().optional(),
    /** Trusted plugin publisher keys; `plugin-signature-policy.ts` reads a malformed block as trusting nobody. */
    trustedPluginPublishers: z.unknown().optional(),
  })
  .strict();

export type OrganizationPolicy = z.infer<typeof organizationPolicySchema>;

export type Entitlements = z.infer<typeof entitlementsSchema>;
export type Usage = z.infer<typeof usageSchema>;

/**
 * The feedback ticket the audit service returns for an accepted submission.
 *
 * `loose` for the same reason every other backend read is: a field the
 * service adds later must not fail a client that only needs these three.
 */
export const feedbackTicketSchema = z
  .object({
    id: z.string().min(1).max(200),
    ticketNumber: z.string().min(1).max(200),
    status: z.string().min(1).max(100),
  })
  .loose();

export type FeedbackTicket = z.infer<typeof feedbackTicketSchema>;

/** Mirrors `createFeedbackSchema` in the audit service. */
export const FEEDBACK_TYPES = [
  'BUG_REPORT',
  'GENERAL_FEEDBACK',
  'FEATURE_REQUEST',
  'UI_UX',
  'PERFORMANCE',
  'DATA_ISSUE',
  'INTEGRATION_ISSUE',
  'DOCUMENTATION',
  'SECURITY_CONCERN',
  'OTHER',
] as const;

export type FeedbackType = (typeof FEEDBACK_TYPES)[number];
