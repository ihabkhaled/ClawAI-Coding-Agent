import { z } from 'zod';

const freeAllowanceSchema = z
  .object({
    limit: z.number().nullable(),
    used: z.number(),
    remaining: z.number().nullable(),
    resetsAt: z.string().max(64),
    /** ADR-162: absent on a server without the meter. */
    meterUsedPercent: z.number().nullable().optional(),
  })
  .loose();

/** Loose for the same reason every backend read is: a new field must not fail an old client. */
export const creditWalletSchema = z
  .object({
    grantMicroUsd: z.number(),
    purchasedMicroUsd: z.number(),
    reservedMicroUsd: z.number(),
    availableMicroUsd: z.number(),
    periodGrantMicroUsd: z.number(),
    periodKey: z.string().max(64),
    grantResetsAt: z.string().max(64),
    adminBypass: z.boolean(),
    meteringEnabled: z.boolean(),
    freeAllowance: freeAllowanceSchema.nullable().optional(),
  })
  .loose();
