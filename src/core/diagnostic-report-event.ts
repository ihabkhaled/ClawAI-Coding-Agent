import {
  DIAGNOSTIC_CONSENT_CATEGORY,
  DIAGNOSTIC_LOG_TAIL_CONSENT_CATEGORY,
  DIAGNOSTIC_SCHEMA_VERSION,
  EXAMPLE_INSTALLATION_ID,
  MAX_DIAGNOSTIC_COUNT,
} from './diagnostic-report-event.constants';
import { diagnosticEventSchema } from './diagnostic-report-event.schema';
import { redactValue } from './redaction';

import type {
  DiagnosticBatch,
  DiagnosticEnvelope,
  DiagnosticEvent,
  DiagnosticExampleInput,
  DiagnosticFact,
} from './diagnostic-report-event.types';
import type { DiagnosticFailure } from './diagnostic-report-signals.types';

type EventFacts = Pick<DiagnosticEvent, 'attempt_count' | 'event_type' | 'outcome' | 'retryable'> &
  Partial<
    Pick<
      DiagnosticEvent,
      'error_code' | 'log_tail' | 'message' | 'recovery_result' | 'stack_fingerprint' | 'tool_name'
    >
  >;

function osFamily(platform: string): DiagnosticEvent['os_family'] {
  if (platform === 'win32') return 'WINDOWS';
  if (platform === 'darwin') return 'MACOS';
  return platform === 'linux' ? 'LINUX' : 'OTHER';
}

function failureFacts(failure: DiagnosticFailure): EventFacts {
  const shared = {
    error_code: failure.code,
    attempt_count: failure.attempt,
    retryable: failure.retryable,
    ...failure.text,
  };
  switch (failure.kind) {
    case 'run-failed':
      return { ...shared, event_type: 'RUN', outcome: 'FAILURE' };
    case 'run-stalled':
      return { ...shared, event_type: 'RUN', outcome: 'TIMEOUT' };
    case 'retries-exhausted':
      return { ...shared, event_type: 'RECOVERY', outcome: 'FAILURE', recovery_result: 'FAILED' };
    case 'tool-arguments-invalid':
      return {
        ...shared,
        event_type: 'TOOL_CALL',
        outcome: 'FAILURE',
        ...(failure.toolName === undefined ? {} : { tool_name: failure.toolName }),
      };
  }
}

function factsOf(fact: DiagnosticFact): EventFacts {
  if (fact.kind === 'failure') return failureFacts(fact.failure);
  return {
    event_type: fact.name === 'runsSucceeded' ? 'RUN' : 'TOOL_CALL',
    outcome: 'SUCCESS',
    attempt_count: Math.min(fact.value, MAX_DIAGNOSTIC_COUNT),
    retryable: false,
  };
}

/**
 * Builds one report, field by field, from typed facts.
 *
 * The result is then redacted and checked against the strict schema. A value the
 * redactor had to change no longer has an allowed shape, so the whole report is
 * dropped (`undefined`) rather than sent with a hole in it.
 */
export function buildDiagnosticEvent(
  fact: DiagnosticFact,
  envelope: DiagnosticEnvelope,
): DiagnosticEvent | undefined {
  const facts = factsOf(fact);
  const candidate: DiagnosticEvent = {
    event_id: envelope.eventId,
    observed_at: envelope.observedAt,
    sequence: envelope.sequence,
    extension_version: envelope.extensionVersion,
    os_family: osFamily(envelope.platform),
    ...facts,
    consent_category:
      facts.log_tail === undefined
        ? DIAGNOSTIC_CONSENT_CATEGORY
        : DIAGNOSTIC_LOG_TAIL_CONSENT_CATEGORY,
  };
  const parsed = diagnosticEventSchema.safeParse(redactValue(candidate));
  return parsed.success ? parsed.data : undefined;
}

export function buildDiagnosticBatch(
  installationId: string,
  events: readonly DiagnosticEvent[],
): DiagnosticBatch {
  return {
    schema_version: DIAGNOSTIC_SCHEMA_VERSION,
    installation_id: installationId,
    events: [...events],
  };
}

/** What a report looks like, for someone deciding before anything was recorded. */
export function exampleDiagnosticBatch(input: DiagnosticExampleInput): DiagnosticBatch {
  const envelope = { ...input, eventId: EXAMPLE_INSTALLATION_ID };
  const facts: readonly DiagnosticFact[] = [
    {
      kind: 'failure',
      failure: {
        kind: 'tool-arguments-invalid',
        code: 'TOOL_ARGUMENTS_INVALID',
        toolName: 'workspace.files',
        attempt: 1,
        retryable: true,
        text: { message: 'class=Other step=tool-admission' },
      },
    },
    { kind: 'count', name: 'runsSucceeded', value: 3 },
  ];
  const events = facts.flatMap((fact, sequence) => {
    const event = buildDiagnosticEvent(fact, { ...envelope, sequence });
    return event === undefined ? [] : [event];
  });
  return buildDiagnosticBatch(EXAMPLE_INSTALLATION_ID, events);
}
