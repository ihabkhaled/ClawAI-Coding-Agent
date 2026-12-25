import { z } from 'zod';

import {
  DIAGNOSTIC_LOG_TAIL_PATTERN,
  DIAGNOSTIC_MESSAGE_PATTERN,
} from './diagnostic-report-context.constants';
import {
  DIAGNOSTIC_BATCH_EVENTS,
  DIAGNOSTIC_CONSENT_CATEGORY,
  DIAGNOSTIC_LOG_TAIL_CONSENT_CATEGORY,
  DIAGNOSTIC_NAME_PATTERN,
  DIAGNOSTIC_SCHEMA_VERSION,
  DIAGNOSTIC_VERSION_PATTERN,
  MAX_DIAGNOSTIC_COUNT,
} from './diagnostic-report-event.constants';
import { DIAGNOSTIC_CODE_PATTERN } from './diagnostic-report-signals.constants';

/**
 * Every field a report may hold. It is a strict subset of the server's schema:
 * the server also accepts model, run and session ids, and leaving them out here
 * means this extension cannot send them. `message` and `log_tail` accept only
 * the fixed shapes, so free text does not fit them either.
 */
export const diagnosticEventSchema = z
  .object({
    event_id: z.uuid(),
    event_type: z.enum(['TOOL_CALL', 'RUN', 'RECOVERY']),
    observed_at: z.iso.datetime(),
    sequence: z.number().int().min(0).max(2_147_483_647),
    extension_version: z.string().regex(DIAGNOSTIC_VERSION_PATTERN),
    os_family: z.enum(['WINDOWS', 'MACOS', 'LINUX', 'OTHER']),
    tool_name: z.string().regex(DIAGNOSTIC_NAME_PATTERN).optional(),
    error_code: z.string().regex(DIAGNOSTIC_CODE_PATTERN).optional(),
    message: z.string().regex(DIAGNOSTIC_MESSAGE_PATTERN).optional(),
    log_tail: z.string().regex(DIAGNOSTIC_LOG_TAIL_PATTERN).optional(),
    stack_fingerprint: z
      .string()
      .regex(/^[\da-f]{64}$/u)
      .optional(),
    attempt_count: z.number().int().min(0).max(MAX_DIAGNOSTIC_COUNT),
    outcome: z.enum(['SUCCESS', 'FAILURE', 'TIMEOUT']),
    retryable: z.boolean(),
    recovery_result: z.literal('FAILED').optional(),
    consent_category: z.enum([DIAGNOSTIC_CONSENT_CATEGORY, DIAGNOSTIC_LOG_TAIL_CONSENT_CATEGORY]),
  })
  .strict();

export const diagnosticBatchSchema = z
  .object({
    schema_version: z.literal(DIAGNOSTIC_SCHEMA_VERSION),
    installation_id: z.uuid(),
    events: z.array(diagnosticEventSchema).min(1).max(DIAGNOSTIC_BATCH_EVENTS),
  })
  .strict();
