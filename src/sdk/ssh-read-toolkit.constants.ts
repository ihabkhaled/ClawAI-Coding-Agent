import { SSH_READ_HOSTS_OPERATION, SSH_REMOTE_COMMANDS } from '../core/ssh-read.constants';

import type { AgentToolCategory } from './workspace-toolkit.types';

/** Its own grant: no default, mode or profile gives it, and the tool also needs its own switch (`sshRead`). */
export const SSH_READ_TOOL_OPERATIONS: Readonly<Record<string, AgentToolCategory>> =
  Object.fromEntries(
    [SSH_READ_HOSTS_OPERATION, ...Object.keys(SSH_REMOTE_COMMANDS)].map((operation) => [
      operation,
      'ssh' as const,
    ]),
  );
