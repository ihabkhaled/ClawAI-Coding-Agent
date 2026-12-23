import type { conversationBranchMessageSchema, threadLineageSchema } from './conversation-branch';
import type { z } from 'zod';

/** What `GET /chat-threads/:id/lineage` answers. */
export type ThreadLineage = z.infer<typeof threadLineageSchema>;

export type ConversationBranchMessage = z.infer<typeof conversationBranchMessageSchema>;

/** One conversation the panel can open. */
export interface ConversationLink {
  readonly threadId: string;
  readonly label: string;
}

/** Host to panel: where the shown conversation came from, and what was branched off it. */
export interface ConversationLinksMessage {
  readonly type: 'links';
  readonly threadId: string;
  readonly parent?: ConversationLink;
  readonly parentDeleted: boolean;
  readonly branches: readonly ConversationLink[];
}
