import { z } from 'zod';

const idSchema = z.string().min(1).max(255);

const lineageEntrySchema = z
  .object({
    id: idSchema,
    title: z.string().nullable(),
    createdAt: z.string(),
  })
  .loose();

export const threadLineageSchema = z
  .object({
    threadId: idSchema,
    parent: lineageEntrySchema.nullable(),
    parentDeleted: z.boolean(),
    branches: z.array(lineageEntrySchema),
  })
  .loose();

/** Panel to host. The server checks again that the message belongs to the thread, and to the user. */
export const conversationBranchMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('branch'), threadId: idSchema, messageId: idSchema }).strict(),
  z.object({ type: z.literal('links'), threadId: idSchema }).strict(),
  z.object({ type: z.literal('open'), threadId: idSchema }).strict(),
]);
