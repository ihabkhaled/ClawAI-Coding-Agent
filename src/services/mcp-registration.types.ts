import type { ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { RuntimeToolRegistration } from './runtime-tool-router';

export interface McpToolRegistration extends RuntimeToolRegistration {
  /** Called before the user is asked; binds the answer to the server it describes. */
  readonly approvalDetail: (invocation: ToolInvocation) => Promise<string | undefined>;
}
