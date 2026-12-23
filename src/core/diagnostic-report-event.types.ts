import type {
  diagnosticBatchSchema,
  diagnosticEventSchema,
} from './diagnostic-report-event.schema';
import type { DiagnosticCounts, DiagnosticFailure } from './diagnostic-report-signals.types';
import type { z } from 'zod';

/** One report as it goes over the wire. */
export type DiagnosticEvent = z.infer<typeof diagnosticEventSchema>;

/** The body of one send. */
export type DiagnosticBatch = z.infer<typeof diagnosticBatchSchema>;

/** The facts about this installation and moment that go with every report. */
export interface DiagnosticEnvelope {
  readonly eventId: string;
  readonly observedAt: string;
  readonly sequence: number;
  readonly extensionVersion: string;
  /** `process.platform`; only the family it belongs to is sent. */
  readonly platform: string;
}

export interface DiagnosticExampleInput {
  readonly extensionVersion: string;
  readonly platform: string;
  readonly observedAt: string;
}

export type DiagnosticFact =
  | { readonly kind: 'failure'; readonly failure: DiagnosticFailure }
  | {
      readonly kind: 'count';
      readonly name: keyof DiagnosticCounts;
      readonly value: number;
    };
