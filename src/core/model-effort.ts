import { z } from 'zod';

/**
 * How hard the model itself thinks, lowest first. The values are the server's effort names; MINIMAL is shown as
 * Instant. This is separate from the run size (`effortMode`), which decides how much a run may spend.
 */
export const MODEL_EFFORTS = ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH', 'MAX'] as const;

export type ModelEffort = (typeof MODEL_EFFORTS)[number];

/** What the picker shows before a pick. It is never sent unless somebody chose it. */
export const DEFAULT_MODEL_EFFORT: ModelEffort = 'MINIMAL';

export const modelEffortSchema = z.enum(MODEL_EFFORTS);

/** A level a settings file or a flag names, or undefined for anything unknown: nothing is then sent. */
export function parseModelEffort(value: unknown): ModelEffort | undefined {
  return MODEL_EFFORTS.find((level) => level === value);
}
