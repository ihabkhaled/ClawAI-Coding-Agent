import { z } from 'zod';

/** Replies of a debug adapter: another extension's data, so only the fields used are read. */
const reference = z.number().int().min(0).catch(0);
const hint = z
  .object({ lazy: z.boolean().optional().catch(undefined) })
  .optional()
  .catch(undefined);

export const debugThreadsSchema = z.object({
  threads: z.array(z.object({ id: z.number(), name: z.string() })),
});

export const debugStackSchema = z.object({
  stackFrames: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      line: z.number().int().optional().catch(undefined),
      source: z
        .object({ path: z.string().optional().catch(undefined) })
        .optional()
        .catch(undefined),
    }),
  ),
});

export const debugScopesSchema = z.object({
  scopes: z.array(
    z.object({
      name: z.string(),
      variablesReference: reference,
      expensive: z.boolean().catch(false),
    }),
  ),
});

export const debugVariablesSchema = z.object({
  variables: z.array(
    z.object({
      name: z.string(),
      value: z.string().catch(''),
      type: z.string().optional().catch(undefined),
      variablesReference: reference,
      presentationHint: hint,
    }),
  ),
});
